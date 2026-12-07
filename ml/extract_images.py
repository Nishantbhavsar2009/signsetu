"""Build the cross-source test set: run MediaPipe Hand Landmarker over a folder of
ISL alphabet images (one sub-folder per letter) and save features.

Usage:
  python ml/extract_images.py --root IMAGES_ROOT --model hand_landmarker.task \
      --per-letter 60 --source "priyavshah/indian-sign-language-alphabet-dataset-az (CC0)"
Output: ml/cache/cross_source.npz  (X, y, source, detect_rate)
"""
from __future__ import annotations

import argparse
from pathlib import Path

import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision

from features import LETTERS, order_hands

ROOT = Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--per-letter", type=int, default=60)
    ap.add_argument("--source", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    det = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=mpt.BaseOptions(model_asset_path=a.model), num_hands=2,
        min_hand_detection_confidence=0.3, running_mode=vision.RunningMode.IMAGE))

    dirs = {p.name.upper(): p for p in Path(a.root).rglob("*") if p.is_dir() and len(p.name) == 1 and p.name.upper() in LETTERS}
    rng = np.random.default_rng(3)
    H, NH, y, tried, found = [], [], [], 0, 0
    for li, L in enumerate(LETTERS):
        if L not in dirs:
            print("missing folder", L); continue
        files = sorted(f for f in dirs[L].iterdir() if f.suffix.lower() in (".jpg", ".jpeg", ".png"))
        files = [files[i] for i in rng.permutation(len(files))[: a.per_letter]]
        n = 0
        for f in files:
            tried += 1
            res = det.detect(mp.Image.create_from_file(str(f)))
            if not res.hand_landmarks:
                continue
            hands = [np.array([[p.x, p.y, p.z] for p in h]) for h in res.hand_landmarks[:2]]
            hs = order_hands(hands)
            pad = np.full((2, 21, 3), -1.0); pad[: len(hs)] = np.stack(hs)
            H.append(pad); NH.append(len(hs)); y.append(li); n += 1; found += 1
        print(L, f"{n}/{len(files)}")
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    np.savez(out, H=np.array(H), nh=np.array(NH), y=np.array(y), source=a.source, detect_rate=found / max(tried, 1))
    print("saved", out, len(y), "detect rate", round(found / max(tried, 1), 3))


if __name__ == "__main__":
    main()
