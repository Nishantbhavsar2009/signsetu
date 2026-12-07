"""Feature/augmentation experiments, tuned ONLY on the dev signer (priyavshah).

Protocol: train on eraakash only, report macro top-1 on priyavshah (dev).
The atharva test set is never loaded here.

Usage: python ml/experiment.py --csv PATH [--variants base,angles,angles3d]
"""
from __future__ import annotations

import argparse
import time

import numpy as np
from sklearn.preprocessing import StandardScaler

import features as F
import train as T


# ---- v2: rotation/scale-invariant hand-shape features (experiment only; NOT shipped) ----
# Joint-angle cosines and within-hand distances describe the hand SHAPE
# independently of how the hand is turned, which should transfer better
# between signers and cameras than raw coordinates alone.
FINGER_BASES = (1, 5, 9, 13, 17)
SHAPE_DIM = 15 + 10 + 5  # joint angles, tip-tip distances, tip-wrist distances
FEATURE_DIM_V2 = F.FEATURE_DIM + 2 * SHAPE_DIM  # 214


def hand_shape(h: np.ndarray) -> np.ndarray:
    out = np.zeros(SHAPE_DIM, dtype=np.float64)
    k = 0
    for b in FINGER_BASES:
        chain = (0, b, b + 1, b + 2, b + 3)
        for j in range(1, 4):
            u = h[chain[j - 1]] - h[chain[j]]
            v = h[chain[j + 1]] - h[chain[j]]
            nu, nv = np.linalg.norm(u), np.linalg.norm(v)
            out[k] = float(u @ v) / (nu * nv) if nu > 1e-9 and nv > 1e-9 else 0.0
            k += 1
    s = F.hand_scale(h)
    for ii in range(5):
        for jj in range(ii + 1, 5):
            out[k] = np.linalg.norm(h[F.TIPS[ii]] - h[F.TIPS[jj]]) / s
            k += 1
    for t in F.TIPS:
        out[k] = np.linalg.norm(h[t] - h[0]) / s
        k += 1
    return out


def features_v2(hands: list[np.ndarray]) -> np.ndarray:
    out = np.zeros(FEATURE_DIM_V2, dtype=np.float64)
    out[:F.FEATURE_DIM] = F.features(hands)
    out[F.FEATURE_DIM : F.FEATURE_DIM + SHAPE_DIM] = hand_shape(hands[0])
    if len(hands) == 2:
        out[F.FEATURE_DIM + SHAPE_DIM :] = hand_shape(hands[1])
    return out


def rot3d(h, rng, max_deg):
    """Rotate a hand about its own centre around x and y (viewpoint change)."""
    a, b = np.deg2rad(rng.uniform(-max_deg, max_deg, 2))
    Ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    Rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    c = h.mean(0)
    return (h - c) @ (Rx @ Ry).T + c


def run(name, samples, y, dev_hands, dev_y, feat_fn, aug3d, rng_seed=0):
    rng = np.random.default_rng(rng_seed)
    X, Y = [], []
    for i in range(len(y)):
        hs = F.order_hands(samples[i])
        X.append(feat_fn(hs)); Y.append(y[i])
        for _ in range(2):
            a = T.augment(samples[i], rng)
            if aug3d:
                # z from MediaPipe is roughly in x units; rescale before rotating
                a = [rot3d(h, rng, aug3d) for h in a]
                a = F.order_hands(a)
            X.append(feat_fn(a)); Y.append(y[i])
    X, Y = np.asarray(X), np.asarray(Y)
    sc = StandardScaler().fit(X)
    m = T.make_mlp().fit(sc.transform(X), Y)
    Xd = np.array([feat_fn(F.order_hands(h)) for h in dev_hands])
    prob = m.predict_proba(sc.transform(Xd))
    acc = T.macro_acc(dev_y, prob.argmax(1))
    top3 = np.argsort(-prob, 1)[:, :3]
    t3 = float(np.mean([np.mean((top3[dev_y == c] == c).any(1)) for c in np.unique(dev_y)]))
    print(f"{name:28s} dev macro top1 {acc:.4f}  top3 {t3:.4f}", flush=True)
    return acc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", required=True)
    ap.add_argument("--dev", default=str(T.ROOT / "ml/cache/priyavshah.npz"))
    ap.add_argument("--variants", default="base,shape,shape_aug3d20,shape_aug3d35")
    ap.add_argument("--sub", type=int, default=2, help="use every n-th training row (speed)")
    a = ap.parse_args()
    T.AUG_3D_DEG = 0  # this script applies its own 3-D rotation per variant
    samples, y = T.load_hands(a.csv)
    idx = np.arange(0, len(y), a.sub)
    samples = [samples[i] for i in idx]; y = y[idx]
    dh, dy = T.load_npz_hands(np.load(a.dev, allow_pickle=True))
    t0 = time.time()
    for v in a.variants.split(","):
        fn = F.features if v.startswith("base") else features_v2
        aug = 0
        if "aug3d" in v:
            aug = int(v.split("aug3d")[1])
        run(v, samples, y, dh, dy, fn, aug)
        print(f"  ({time.time()-t0:.0f}s)", flush=True)


if __name__ == "__main__":
    main()
