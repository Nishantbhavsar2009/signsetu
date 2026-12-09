"""Tune the calibration blend (alpha, tau) on the DEV signer only (priyavshah),
using an eraakash-only model and the same simulation as train.calibration_eval
(both the "teach every letter" and "teach 5 letters" scenarios).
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
    X, src = T.featurise(samples, idx, n_aug=2)
    sc = StandardScaler().fit(X); m = T.make_mlp().fit(sc.transform(X), y[src])
    dh, dy = T.load_npz_hands(np.load(T.ROOT / "ml/cache/priyavshah.npz", allow_pickle=True))
    Z = sc.transform(np.array([features(order_hands(h)) for h in dh])); prob = m.predict_proba(Z)
    print("dev before", round(T.macro_acc(dy, prob.argmax(1)), 4), "unique poses", int(T.pose_groups(Z).max() + 1), "of", len(dy))
    for alpha in (0.5, 0.7, 0.85, 1.0):
        for tau in (0.05, 0.1, 0.2, 0.3, 0.5):
            r = T.calibration_eval(prob, Z, dy, reps=5, rng=np.random.default_rng(11), alpha=alpha, tau=tau)
            sp = r["sparse"]
            score = (r["macro_acc_after"] + sp["taught_after"]) / 2
            print(f"alpha {alpha} tau {tau}: all {r['macro_acc_before']}->{r['macro_acc_after']} | taught {sp['taught_before']}->{sp['taught_after']} "
                  f"| others {sp['other_before']}->{sp['other_after']} | score {score:.4f}", flush=True)


if __name__ == "__main__":
    main()
