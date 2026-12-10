# Copyright (C) 2026
# SPDX-License-Identifier: MIT
"""Review policy port từ M29 (Confidence-Based Human Review).

Nguồn logic: A-034/DEMO_M29 (src/policy.py, configs/default_policy.yaml).

Tóm tắt: tính ngưỡng Otsu theo từng class, gắn cờ bất thường cho từng box
(low_confidence, near_threshold, tiny_box, huge_box, high_density, rare_class,
invalid_geometry), tính risk_score và đưa các box có bất thường vào review queue.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from math import sqrt
from typing import Iterable


DEFAULT_POLICY: dict = {
    # Otsu per-class
    "num_bins": 64,
    "min_samples_for_otsu": 20,
    "min_std_for_otsu": 0.01,
    "min_threshold": 0.15,
    "max_threshold": 0.85,
    "default_threshold": 0.45,
    "use_global_otsu_fallback": True,
    # Anomaly rules
    "near_margin": 0.05,
    "tiny_area_ratio": 0.0015,
    "min_box_side_px": 8.0,
    "huge_area_ratio": 0.85,
    "high_density_box_count": 25,
    "high_density_conf_cap": 0.75,
    "rare_class_min_count": 15,
    # Risk weights
    "weights": {
        "low_confidence": 1.0,
        "near_threshold": 0.45,
        "tiny_box": 0.35,
        "huge_box": 0.30,
        "high_density": 0.25,
        "rare_class": 0.40,
        "invalid_geometry": 1.0,
    },
}


def _clip(value: float, low: float, high: float) -> float:
    return min(high, max(low, value))


def _mean(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def _pstdev(values: list[float]) -> float:
    if not values:
        return 0.0
    mean = _mean(values)
    return sqrt(sum((value - mean) ** 2 for value in values) / len(values))


def otsu_threshold(
    confidences: list[float],
    *,
    num_bins: int = 64,
    min_samples: int = 20,
    min_std: float = 0.01,
    min_threshold: float = 0.15,
    max_threshold: float = 0.85,
    fallback_threshold: float = 0.45,
) -> tuple[float, float | None, str]:
    """Port của `compute_otsu_threshold` trong M29.

    Trả về `(final_threshold, raw_otsu_threshold, method)`.
    """
    arr = list(confidences)
    if len(arr) < min_samples:
        return _clip(fallback_threshold, min_threshold, max_threshold), None, (
            "fallback_small_sample"
        )

    std_val = _pstdev(arr)
    c_min = min(arr)
    c_max = max(arr)
    if std_val < min_std or (c_max - c_min) < 1e-5:
        return _clip(fallback_threshold, min_threshold, max_threshold), None, (
            "fallback_degenerate"
        )

    bins = max(4, int(num_bins))
    width = (c_max - c_min) / bins
    hist = [0] * bins
    for conf in arr:
        idx = int((conf - c_min) / width)
        if idx < 0:
            idx = 0
        elif idx >= bins:
            idx = bins - 1
        hist[idx] += 1

    non_empty_bins = sum(1 for count in hist if count > 0)
    if non_empty_bins <= 1:
        return _clip(fallback_threshold, min_threshold, max_threshold), None, (
            "fallback_degenerate"
        )

    edges = [c_min + i * width for i in range(bins + 1)]
    centers = [(edges[i] + edges[i + 1]) / 2 for i in range(bins)]
    total = float(len(arr))
    probs = [count / total for count in hist]

    weight_before = 0.0
    sum_before = 0.0
    mean_total = sum(prob * center for prob, center in zip(probs, centers))

    candidates: list[tuple[int, float]] = []
    for index in range(bins - 1):
        weight_before += probs[index]
        sum_before += probs[index] * centers[index]
        weight_after = 1.0 - weight_before
        if weight_before <= 1e-12 or weight_after <= 1e-12:
            continue
        mean_before = sum_before / weight_before
        mean_after = (mean_total - sum_before) / weight_after
        variance = weight_before * weight_after * (mean_before - mean_after) ** 2
        candidates.append((index, variance))

    if not candidates:
        return _clip(fallback_threshold, min_threshold, max_threshold), None, (
            "fallback_degenerate"
        )

    max_var = max(variance for _, variance in candidates)
    if max_var <= 0.0:
        return _clip(fallback_threshold, min_threshold, max_threshold), None, (
            "fallback_degenerate"
        )

    tol = 1e-12 + 1e-9 * abs(max_var)
    internal_edges = edges[1:-1]
    best_edges = [
        internal_edges[index]
        for index, variance in candidates
        if abs(variance - max_var) <= tol
    ]
    raw_threshold = _mean(best_edges)
    final_threshold = _clip(raw_threshold, min_threshold, max_threshold)
    return float(final_threshold), float(raw_threshold), "otsu"


def _per_class_thresholds(boxes: list[dict], config: dict) -> tuple[dict[str, dict], float]:
    if not boxes:
        return {}, float(config["default_threshold"])

    otsu_kwargs = {
        "num_bins": config["num_bins"],
        "min_samples": config["min_samples_for_otsu"],
        "min_std": config["min_std_for_otsu"],
        "min_threshold": config["min_threshold"],
        "max_threshold": config["max_threshold"],
    }

    all_confs = [box["conf"] for box in boxes]
    global_otsu, _, global_method = otsu_threshold(
        all_confs, fallback_threshold=config["default_threshold"], **otsu_kwargs
    )

    if config["use_global_otsu_fallback"] and global_method == "otsu":
        fallback_value = global_otsu
    else:
        fallback_value = config["default_threshold"]

    by_label: dict[str, list[float]] = defaultdict(list)
    for box in boxes:
        by_label[box["label"]].append(box["conf"])

    thresholds: dict[str, dict] = {}
    for label, confs in sorted(by_label.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        final_t, raw_t, method = otsu_threshold(
            confs, fallback_threshold=fallback_value, **otsu_kwargs
        )
        if (
            method != "otsu"
            and config["use_global_otsu_fallback"]
            and global_method == "otsu"
        ):
            method = f"{method}->global_otsu"

        thresholds[label] = {
            "label": label,
            "sample_count": len(confs),
            "threshold": round(final_t, 6),
            "raw_otsu_threshold": round(raw_t, 6) if raw_t is not None else None,
            "method": method,
            "mean_conf": round(_mean(confs), 6),
            "std_conf": round(_pstdev(confs), 6),
            "min_conf": round(min(confs), 6),
            "max_conf": round(max(confs), 6),
            "is_rare": len(confs) < config["rare_class_min_count"],
        }

    return thresholds, round(global_otsu, 6)


def _evaluate_box(box: dict, class_threshold: dict, config: dict) -> tuple[list[str], float]:
    """Port của `evaluate_box_anomalies` trong M29."""
    reasons: list[str] = []
    weights = config["weights"]
    threshold = class_threshold["threshold"]
    risk = 0.0

    x1, y1, x2, y2 = box["bbox_xyxy"]
    if x2 <= x1 or y2 <= y1:
        reasons.append("invalid_geometry")
        risk += float(weights.get("invalid_geometry", 1.0))

    conf = box["conf"]
    if conf < threshold:
        reasons.append("low_confidence")
        deficit = (threshold - conf) / max(threshold, 1e-6)
        risk += float(weights.get("low_confidence", 1.0)) + 0.5 * deficit
    elif conf <= threshold + config["near_margin"]:
        reasons.append("near_threshold")
        proximity = 1.0 - (conf - threshold) / max(config["near_margin"], 1e-6)
        risk += float(weights.get("near_threshold", 0.45)) * (0.5 + 0.5 * proximity)

    box_width = max(0.0, x2 - x1)
    box_height = max(0.0, y2 - y1)
    area_ratio = None
    image_width = box.get("image_width")
    image_height = box.get("image_height")
    if image_width and image_height:
        image_area = float(image_width * image_height)
        if image_area > 0:
            area_ratio = (box_width * box_height) / image_area

    is_tiny = False
    if area_ratio is not None and area_ratio < config["tiny_area_ratio"]:
        is_tiny = True
    elif min(box_width, box_height) < config["min_box_side_px"]:
        is_tiny = True
    if is_tiny:
        reasons.append("tiny_box")
        risk += float(weights.get("tiny_box", 0.35))

    if (
        area_ratio is not None
        and config["huge_area_ratio"] < 1.0
        and area_ratio > config["huge_area_ratio"]
    ):
        reasons.append("huge_box")
        risk += float(weights.get("huge_box", 0.30))

    if (
        box.get("frame_box_count", 0) >= config["high_density_box_count"]
        and conf < config["high_density_conf_cap"]
    ):
        reasons.append("high_density")
        risk += float(weights.get("high_density", 0.25))

    if class_threshold["is_rare"]:
        reasons.append("rare_class")
        risk += float(weights.get("rare_class", 0.40))

    return reasons, round(risk, 6)


def _record_image_size(record: dict) -> tuple[int | None, int | None]:
    width = record.get("width", record.get("image_width", record.get("img_width")))
    height = record.get("height", record.get("image_height", record.get("img_height")))
    try:
        width = int(width) if width is not None else None
    except (TypeError, ValueError):
        width = None
    try:
        height = int(height) if height is not None else None
    except (TypeError, ValueError):
        height = None
    return width, height


def build_review(
    payload: dict,
    job_frame_set: Iterable[int],
    config: dict | None = None,
) -> dict:
    """Áp dụng review policy M29 lên payload prelabel, trả về review queue.

    `payload` cần dạng: {"records": [{"frame_index": int, "width": int?, "height": int?,
    "boxes": [{"label": str, "conf": float, "bbox_xyxy": [x1,y1,x2,y2], "box_index": int?}]}]}
    """
    cfg = dict(DEFAULT_POLICY)
    if config:
        cfg.update(config)
    if "weights" in (config or {}):
        merged = dict(DEFAULT_POLICY["weights"])
        merged.update(config["weights"])
        cfg["weights"] = merged

    allowed_frames = set(job_frame_set)
    records = payload.get("records", []) or []

    boxes: list[dict] = []
    for record in records:
        try:
            frame_index = int(record.get("frame_index"))
        except (TypeError, ValueError):
            continue
        if frame_index not in allowed_frames:
            continue

        raw_boxes = record.get("boxes", []) or []
        image_width, image_height = _record_image_size(record)
        frame_box_count = len(raw_boxes)
        for box in raw_boxes:
            try:
                conf = float(box["conf"])
            except (KeyError, TypeError, ValueError):
                continue
            bbox = box.get("bbox_xyxy")
            if not bbox or len(bbox) < 4:
                continue
            try:
                bbox_xyxy = (
                    float(bbox[0]),
                    float(bbox[1]),
                    float(bbox[2]),
                    float(bbox[3]),
                )
            except (TypeError, ValueError):
                continue

            box_index = box.get("box_index")
            try:
                box_index = int(box_index) if box_index is not None else 0
            except (TypeError, ValueError):
                box_index = 0

            boxes.append({
                "frame_index": frame_index,
                "box_index": box_index,
                "label": str(box.get("label", "unknown")),
                "conf": conf,
                "bbox_xyxy": bbox_xyxy,
                "image_width": image_width,
                "image_height": image_height,
                "frame_box_count": frame_box_count,
            })

    if not boxes:
        return {
            "frames": [],
            "boxes": [],
            "review_count": 0,
            "global_threshold": round(float(cfg["default_threshold"]), 6),
            "class_thresholds": {},
            "rare_classes": [],
            "reason_counts": {},
        }

    class_thresholds, global_otsu = _per_class_thresholds(boxes, cfg)

    queue_boxes: list[dict] = []
    frames: dict[int, dict] = {}
    reason_counter: Counter[str] = Counter()

    for box in boxes:
        class_threshold = class_thresholds[box["label"]]
        reasons, risk = _evaluate_box(box, class_threshold, cfg)
        for reason in reasons:
            reason_counter[reason] += 1
        if not reasons:
            continue

        item = {
            "frame_index": box["frame_index"],
            "box_index": box["box_index"],
            "label": box["label"],
            "confidence": box["conf"],
            "applied_threshold": class_threshold["threshold"],
            "risk_score": risk,
            "reasons": reasons,
            "reason": reasons[0],
            "bbox_xyxy": list(box["bbox_xyxy"]),
        }
        queue_boxes.append(item)

        frame = frames.setdefault(box["frame_index"], {
            "frame_index": box["frame_index"],
            "boxes": [],
            "lowest_confidence": box["conf"],
            "risk_score": risk,
            "reasons": set(),
        })
        frame["boxes"].append(item)
        frame["lowest_confidence"] = min(frame["lowest_confidence"], box["conf"])
        frame["risk_score"] = max(frame["risk_score"], risk)
        frame["reasons"].update(reasons)

    queue_boxes.sort(key=lambda item: (
        -item["risk_score"], item["confidence"], item["frame_index"], item["box_index"]
    ))
    for rank, item in enumerate(queue_boxes, start=1):
        item["queue_rank"] = rank

    frame_list = sorted(
        frames.values(),
        key=lambda frame: (-frame["risk_score"], frame["lowest_confidence"], frame["frame_index"]),
    )
    for frame in frame_list:
        frame["reasons"] = sorted(frame["reasons"])
        frame["boxes"].sort(key=lambda item: (-item["risk_score"], item["confidence"]))

    rare_classes = sorted(
        label for label, threshold in class_thresholds.items() if threshold["is_rare"]
    )

    return {
        "frames": frame_list,
        "boxes": queue_boxes,
        "review_count": len(queue_boxes),
        "global_threshold": global_otsu,
        "class_thresholds": class_thresholds,
        "rare_classes": rare_classes,
        "reason_counts": dict(sorted(reason_counter.items(), key=lambda kv: (-kv[1], kv[0]))),
    }
