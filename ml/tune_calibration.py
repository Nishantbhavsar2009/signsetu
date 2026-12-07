"""Tune the calibration blend (alpha, tau) on the DEV signer only (priyavshah),
using an eraakash-only model, with the same simulation as train.calibration_eval.
The atharva test set is not loaded here.

Usage: python ml/tune_calibration.py --csv PATH
"""
import argparse

import numpy as np
from sklearn.preprocessing import StandardScaler

import train as T
from features import features, order_hands


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--csv", required=True); ap.add_argument("--sub", type=int, default=2)
    a = ap.parse_args()
    samples, y = T.load_hands(a.csv)
    idx = np.arange(0, len(y), a.sub)
    X, src = T.featurise(samples, idx, n_aug=T_AUG)
    sc = StandardScaler().fit(X); m = T.make_mlp().fit(sc.transform(X), y[src])
    dh, dy = T.load_npz_hands(np.load(T.ROOT / "ml/cache/priyavshah.npz", allow_pickle=True))
    Z = sc.transform(np.array([features(order_hands(h)) for h in dh])); prob = m.predict_proba(Z)
    print("dev before", round(T.macro_acc(dy, prob.argmax(1)), 4))
    for alpha in (0.5, 0.7, 0.85, 1.0):
        for tau in (0.03, 0.06, 0.1, 0.2, 0.35):
            T.CAL_ALPHA, T.CAL_TAU = alpha, tau
            r = T.calibration_eval(prob, Z, dy, rng=np.random.default_rng(11))
            print(f"alpha {alpha} tau {tau}: before {r['macro_acc_before']} after {r['macro_acc_after']}", flush=True)


T_AUG = 2
if __name__ == "__main__":
    main()
