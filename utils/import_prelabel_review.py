#!/usr/bin/env python3

import argparse
import json
import sys

import requests


def main() -> int:
    parser = argparse.ArgumentParser(description="Import prelabel JSON into a CVAT job review filter")
    parser.add_argument("--host", default="http://localhost:8080")
    parser.add_argument("--job-id", type=int, required=True)
    parser.add_argument("--prelabel", required=True)
    parser.add_argument("--token", required=True)
    args = parser.parse_args()

    with open(args.prelabel, "r", encoding="utf-8") as prelabel_file:
        payload = json.load(prelabel_file)

    url = f"{args.host.rstrip('/')}/api/jobs/{args.job_id}/prelabel-review/import"
    response = requests.post(
        url,
        json=payload,
        headers={"Authorization": f"Token {args.token}"},
        timeout=30,
    )

    if not response.ok:
        print(response.text, file=sys.stderr)
        return 1

    result = response.json()
    print(json.dumps({
        "job_id": args.job_id,
        "review_count": result.get("review_count", 0),
        "review_frames": len(result.get("frames", [])),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
