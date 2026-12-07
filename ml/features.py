"""Feature extraction shared (by specification) with web/src/features.ts.

Input: one or two hands, each a (21, 3) array of MediaPipe landmarks in
normalised image coordinates (x, y in 0..1, z relative to the wrist).
Output: a fixed-length float vector of FEATURE_DIM values.

Any change here MUST be mirrored in web/src/features.ts; the fixture test
(web/src/features.test.ts) checks both produce the same numbers.
"""
from __future__ import annotations

import numpy as np

TIPS = (4, 8, 12, 16, 20)
HAND_DIM = 63
FEATURE_DIM = HAND_DIM * 2 + 2 + len(TIPS) ** 2 + 1  # 154
LETTERS = [chr(ord("A") + i) for i in range(26)]


def hand_scale(h: np.ndarray) -> float:
    """Wrist -> middle-finger MCP distance in the image plane."""
    s = float(np.hypot(h[9, 0] - h[0, 0], h[9, 1] - h[0, 1]))
    return s if s > 1e-6 else 1e-6


def normalise_hand(h: np.ndarray) -> np.ndarray:
    return ((h - h[0]) / hand_scale(h)).reshape(-1)


def order_hands(hands: list[np.ndarray]) -> list[np.ndarray]:
    """Deterministic order: smaller wrist x first."""
    if len(hands) == 2 and hands[1][0, 0] < hands[0][0, 0]:
        return [hands[1], hands[0]]
    return list(hands)


def features(hands: list[np.ndarray]) -> np.ndarray:
    """hands: list of 1 or 2 (21,3) arrays, ALREADY ordered."""
    out = np.zeros(FEATURE_DIM, dtype=np.float64)
    a = hands[0]
    out[:HAND_DIM] = normalise_hand(a)
    if len(hands) == 2:
        b = hands[1]
        out[HAND_DIM : 2 * HAND_DIM] = normalise_hand(b)
        s = (hand_scale(a) + hand_scale(b)) / 2
        o = 2 * HAND_DIM
        out[o] = (b[0, 0] - a[0, 0]) / s
        out[o + 1] = (b[0, 1] - a[0, 1]) / s
        k = o + 2
        for i in TIPS:
            for j in TIPS:
                out[k] = np.hypot(a[i, 0] - b[j, 0], a[i, 1] - b[j, 1]) / s
                k += 1
        out[-1] = 1.0
    return out

