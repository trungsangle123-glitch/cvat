# Copyright (C) 2026
# SPDX-License-Identifier: MIT

from __future__ import annotations

import json
import statistics
from collections import defaultdict
from pathlib import Path
from typing import Iterable


def otsu_threshold(confs: list[float], bins: int = 100, lo: float = 0.25,
                   hi: float = 1.0, fallback: float = 0.65) -> float:
    if len(confs) < 2:
        return fallback
    if statistics.pstdev(confs) < 0.05:
        return fallback

    hist = [0] * bins
    for conf in confs:
        idx = min(bins - 1, max(0, int((conf - lo) / (hi - lo) * bins)))
        hist[idx] += 1

    total = len(confs)
    centers = [lo + (i + 0.5) * (hi - lo) / bins for i in range(bins)]
    sum_total = sum(count * center for count, center in zip(hist, centers))

    weight_before = 0
    sum_before = 0.0
    best_variance = -1.0
    best_threshold = fallback

    for index in range(bins - 1):
        weight_before += hist[index]
        if weight_before == 0:
            continue
        weight_after = total - weight_before
        if weight_after == 0:
            break
        sum_before += hist[index] * centers[index]
        mean_before = sum_before / weight_before
        mean_after = (sum_total - sum_before) / weight_after
        variance = weight_before * weight_after * (mean_before - mean_after) ** 2
        if variance > best_variance:
            best_variance = variance
            best_threshold = lo + (index + 1) * (hi - lo) / bins

    return round(best_threshold, 4)


def build_review(payload: dict, job_frame_set: Iterable[int], min_samples: int = 20,
                 min_threshold: float = 0.45, max_threshold: float = 0.85,
                 rare_threshold: float = 1.01) -> dict:
    records = payload.get("records", [])
    flat_boxes: list[tuple[dict, dict]] = []
    for record in records:
        for box in record.get("boxes", []):
            flat_boxes.append((record, box))

    confidences = [float(box["conf"])
                   for _, box in flat_boxes if "conf" in box]
    raw_global = otsu_threshold(confidences)
    global_threshold = min(max_threshold, max(min_threshold, round(raw_global, 4)))

    by_class: dict[str, list[float]] = defaultdict(list)
    for _, box in flat_boxes:
        by_class[str(box.get("label", "unknown"))].append(float(box["conf"]))

    thresholds: dict[str, float] = {}
    rare_classes: list[str] = []
    for label, confidences_for_label in sorted(by_class.items(), key=lambda item: item[0]):
        if len(confidences_for_label) >= min_samples:
            raw_class = otsu_threshold(confidences_for_label, fallback=raw_global)
            class_threshold = min(max_threshold, max(min_threshold, round(raw_class, 4)))
            thresholds[label] = max(global_threshold, class_threshold)
        else:
            thresholds[label] = rare_threshold
            rare_classes.append(label)

    allowed_frames = set(job_frame_set)
    frames: dict[int, dict] = {}
    review_boxes: list[dict] = []

    for record, box in flat_boxes:
        frame_index = int(record["frame_index"])
        if frame_index not in allowed_frames:
            continue

        confidence = float(box["conf"])
        label = str(box.get("label", "unknown"))
        threshold = thresholds.get(label, global_threshold)
        if confidence >= threshold:
            continue

        item = {
            "frame_index": frame_index,
            "box_index": box.get("box_index"),
            "label": label,
            "confidence": confidence,
            "applied_threshold": threshold,
            "reason": "RARE_CLASS_GUARD" if label in rare_classes else "BELOW_PER_CLASS_OTSU",
            "bbox_xyxy": box.get("bbox_xyxy"),
        }
        review_boxes.append(item)
        frame = frames.setdefault(frame_index, {
            "frame_index": frame_index,
            "boxes": [],
            "lowest_confidence": confidence,
        })
        frame["boxes"].append(item)
        frame["lowest_confidence"] = min(frame["lowest_confidence"], confidence)

    return {
        "frames": sorted(frames.values(), key=lambda frame: (
            frame["lowest_confidence"], frame["frame_index"]
        )),
        "boxes": sorted(review_boxes, key=lambda box: (
            box["confidence"], box["frame_index"], box["box_index"] if box["box_index"] is not None else 0
        )),
        "global_threshold": global_threshold,
        "class_thresholds": thresholds,
        "rare_classes": rare_classes,
        "review_count": len(review_boxes),
    }


def queue_path(job_dir: Path) -> Path:
    return job_dir / "prelabel_review.json"


def save_queue(job_dir: Path, payload: dict) -> Path:
    job_dir.mkdir(parents=True, exist_ok=True)
    path = queue_path(job_dir)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def load_queue(job_dir: Path) -> dict:
    path = queue_path(job_dir)
    if not path.is_file():
        return {"frames": [], "boxes": [], "review_count": 0}
    return json.loads(path.read_text(encoding="utf-8"))


def mark_reviewed(queue: dict, frames: Iterable[int]) -> dict:
    reviewed = {int(frame) for frame in frames}
    if not reviewed:
        return queue

    queue["frames"] = [
        frame for frame in queue.get("frames", [])
        if int(frame.get("frame_index", -1)) not in reviewed
    ]
    queue["boxes"] = [
        box for box in queue.get("boxes", [])
        if int(box.get("frame_index", -1)) not in reviewed
    ]
    queue["review_count"] = len(queue["boxes"])
    queue["reviewed_frames"] = sorted(
        set(int(frame) for frame in queue.get("reviewed_frames", [])) | reviewed
    )
    return queue
