"""Train + evaluate the SignSetu letter classifier and export it for the browser.

Usage:
  python ml/train.py --csv PATH_TO_eraakash_csv [--cross ml/cache/cross_source.npz]

Writes:
  web/public/model/isl_mlp.json   (weights, CC BY-SA 4.0 because trained on CC BY-SA data)
  web/src/eval/metrics.json       (all numbers shown on the "How accurate is this?" page)
  ml/cache/fixtures.json          (feature fixture rows for the TS parity test)
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix
from sklearn.neighbors import KNeighborsClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

from features import FEATURE_DIM, LETTERS, features, order_hands

ROOT = Path(__file__).resolve().parent.parent
RNG = np.random.default_rng(7)
N_FOLDS = 5
STARTER_N = 10
GAP = 25  # frames dropped either side of a test block (consecutive frames are near-duplicates)
DROP_HAND = 0.25  # share of augmented two-hand copies with one hand removed
AUG_3D_DEG = 35  # viewpoint augmentation; chosen on the dev signer only (see ml/experiment.py, NOTES.md)


def load_hands(csv: str):
    df = pd.read_csv(csv)
    y = df["target"].to_numpy()
    L = df[[c for c in df.columns if c.startswith("left_hand")]].to_numpy().reshape(-1, 21, 3)
    R = df[[c for c in df.columns if c.startswith("right_hand")]].to_numpy().reshape(-1, 21, 3)
    has_r = ~(R == -1).all(axis=(1, 2))
    samples = []
    for i in range(len(df)):
        samples.append([L[i], R[i]] if has_r[i] else [L[i]])
    return samples, y


def load_npz_hands(d):
    H, nh, yy = d["H"], d["nh"], d["y"]
    return [[H[i, j] for j in range(nh[i])] for i in range(len(yy))], yy


def augment(hands, rng):
    hs = [h.copy() for h in hands]
    pts = np.concatenate(hs)
    cx, cy = pts[:, 0].mean(), pts[:, 1].mean()
    mirror = rng.random() < 0.5
    k = np.exp(rng.uniform(np.log(0.8), np.log(1.25)))  # camera aspect-ratio mismatch
    th = np.deg2rad(rng.uniform(-15, 15))
    c, s = np.cos(th), np.sin(th)
    out = []
    for h in hs:
        x, yy = h[:, 0] - cx, h[:, 1] - cy
        if mirror:
            x = -x
        x = x * k
        xr, yr = c * x - s * yy, s * x + c * yy
        h2 = np.stack([xr + cx, yr + cy, h[:, 2]], axis=1)
        h2[:, :2] += rng.normal(0, 0.004, size=(21, 2))
        out.append(h2)
    if AUG_3D_DEG:
        # rotate each hand about its centre around x and y (signer/camera viewpoint)
        a, b = np.deg2rad(rng.uniform(-AUG_3D_DEG, AUG_3D_DEG, 2))
        Ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
        Rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
        out = [(h - h.mean(0)) @ (Rx @ Ry).T + h.mean(0) for h in out]
    out = order_hands(out)
    if len(out) == 2 and rng.random() < DROP_HAND:
        # MediaPipe often loses one hand when hands overlap: teach the model to cope
        out = [out[int(rng.random() < 0.5)]]
    elif len(out) == 2 and rng.random() < 0.3:
        out = [out[1], out[0]]
    return out


def featurise(samples, idx, n_aug=0, rng=RNG):
    X, src = [], []
    for i in idx:
        X.append(features(order_hands(samples[i])))
        src.append(i)
        for _ in range(n_aug):
            X.append(features(augment(samples[i], rng)))
            src.append(i)
    return np.asarray(X), np.asarray(src)


def block_folds(y):
    """Per letter, split its (time-ordered) frames into N_FOLDS contiguous blocks."""
    folds = []
    for k in range(N_FOLDS):
        tr, te = [], []
        for c in np.unique(y):
            ids = np.where(y == c)[0]
            blocks = np.array_split(ids, N_FOLDS)
            test = blocks[k]
            lo, hi = test[0], test[-1]
            te.extend(test)
            tr.extend(i for i in ids if i < lo - GAP or i > hi + GAP)
        folds.append((np.array(tr), np.array(te)))
    return folds


def make_mlp():
    return MLPClassifier(hidden_layer_sizes=(128, 64), alpha=1e-3, batch_size=256,
                         learning_rate_init=1e-3, max_iter=60, early_stopping=True,
                         n_iter_no_change=6, random_state=0)


def macro_acc(y, p):
    return float(np.mean([np.mean(p[y == c] == c) for c in np.unique(y)]))


def per_letter(y, p):
    return {LETTERS[c]: round(float(np.mean(p[y == c] == c)), 4) for c in np.unique(y)}


def export_mlp(scaler, mlp, path: Path):
    layers = [{"W": np.round(W.T, 5).tolist(), "b": np.round(b, 5).tolist()}
              for W, b in zip(mlp.coefs_, mlp.intercepts_)]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({
        "name": "SignSetu ISL fingerspelling MLP",
        "license": "CC BY-SA 4.0 (trained on eraakash/indian-sign-language-hand-landmarks-dataset, CC BY-SA 4.0)",
        "letters": LETTERS, "featureDim": FEATURE_DIM,
        "mean": np.round(scaler.mean_, 6).tolist(), "scale": np.round(scaler.scale_, 6).tolist(),
        "activation": "relu", "layers": layers,
    }, separators=(",", ":")))


CAL_ALPHA, CAL_TAU = 0.85, 0.2  # must equal web/src/calibration.ts; tuned on the dev signer only (ml/tune_calibration.py)


def calibrate_probs(p, z, samples, alpha=None, tau=None):
    """Mirror of web/src/calibration.ts calibrate()."""
    alpha = CAL_ALPHA if alpha is None else alpha
    tau = CAL_TAU if tau is None else tau
    if not samples:
        return p
    sim = {l: np.exp(-min(np.sqrt(np.mean((z - v) ** 2)) for v in s) / tau) for l, s in samples.items()}
    S = sum(sim.values())
    norm = S if S > 1 else 1.0
    out = (1 - alpha * S / norm) * p
    for l, e in sim.items():
        out[l] += alpha * e / norm
    return out


def pose_groups(Z):
    """Identical poses (some photo sets contain duplicates) share a group id, so a
    duplicate can never be both a taught sample and a scored test item."""
    _, g = np.unique(np.round(Z, 5), axis=0, return_inverse=True)
    return g.ravel()


def calibration_eval(prob, Z, yc, k=5, reps=10, n_sparse=5, rng=None, alpha=None, tau=None):
    """Simulate a new signer using "Teach it your hands" on held-out photos.
    all:    k samples of EVERY letter taught (26*k samples); score every other photo.
    sparse: k samples of n_sparse random letters only (the advertised "teach the letters
            you find hard" flow); report accuracy on the taught letters and on the rest.
    Splits are by pose group (see pose_groups)."""
    rng = np.random.default_rng(11) if rng is None else rng
    g = pose_groups(Z)
    res = {"all_before": [], "all_after": [], "sp_taught_before": [], "sp_taught_after": [],
           "sp_other_before": [], "sp_other_after": []}
    letters = np.unique(yc)
    for _ in range(reps):
        cal_groups = {}
        for c in letters:
            gs = rng.permutation(np.unique(g[yc == c]))
            cal_groups[int(c)] = gs[:k] if len(gs) > k else gs[:0]
        def run(taught):
            samples, cal_set = {}, set()
            for c in taught:
                for gid in cal_groups[c]:
                    i = int(np.where(g == gid)[0][0]); samples.setdefault(c, []).append(Z[i]); cal_set.add(gid)
            test = np.array([i for i in range(len(yc)) if g[i] not in cal_set])
            pb = prob[test].argmax(1)
            pa = np.array([calibrate_probs(prob[i], Z[i], samples, alpha, tau).argmax() for i in test])
            return yc[test], pb, pa
        y_, pb, pa = run([int(c) for c in letters if len(cal_groups[int(c)])])
        res["all_before"].append(macro_acc(y_, pb)); res["all_after"].append(macro_acc(y_, pa))
        taught = [int(c) for c in rng.choice(letters, n_sparse, replace=False)]
        y_, pb, pa = run(taught)
        m = np.isin(y_, taught)
        res["sp_taught_before"].append(macro_acc(y_[m], pb[m])); res["sp_taught_after"].append(macro_acc(y_[m], pa[m]))
        res["sp_other_before"].append(macro_acc(y_[~m], pb[~m])); res["sp_other_after"].append(macro_acc(y_[~m], pa[~m]))
    r = {kk: round(float(np.mean(v)), 4) for kk, v in res.items()}
    return {"k_per_letter": k, "repeats": reps, "n_sparse_letters": n_sparse, "unique_poses": int(g.max() + 1),
            "macro_acc_before": r["all_before"], "macro_acc_after": r["all_after"],
            "sparse": {"taught_before": r["sp_taught_before"], "taught_after": r["sp_taught_after"],
                       "other_before": r["sp_other_before"], "other_after": r["sp_other_after"]}}


def json_predict_proba(path: Path, X):
    """Forward pass of the EXPORTED model file (rounded weights), i.e. exactly what the browser serves."""
    m = json.loads(path.read_text())
    h = (X - np.array(m["mean"])) / np.array(m["scale"])
    for i, L in enumerate(m["layers"]):
        h = h @ np.array(L["W"]).T + np.array(L["b"])
        if i < len(m["layers"]) - 1:
            h = np.maximum(h, 0)
    h = np.exp(h - h.max(1, keepdims=True))
    return h / h.sum(1, keepdims=True)


def export_reference_poses(samples, y, path: Path):
    """One real example per letter (closest to the letter's median feature vector) for the skeleton guide."""
    poses = {}
    for c in np.unique(y):
        ids = np.where(y == c)[0][::10]
        F = np.array([features(order_hands(samples[i])) for i in ids])
        med = np.median(F, 0)
        best = ids[int(np.argmin(((F - med) ** 2).sum(1)))]
        poses[LETTERS[c]] = [np.round(h, 4).tolist() for h in order_hands(samples[best])]
    path.write_text(json.dumps(poses, separators=(",", ":")))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", required=True)
    ap.add_argument("--dev", default=str(ROOT / "ml/cache/priyavshah.npz"), help="2nd signer: dev set + extra training data")
    ap.add_argument("--test", default=str(ROOT / "ml/cache/atharva.npz"), help="3rd signer: final held-out test")
    ap.add_argument("--aug", type=int, default=2)
    ap.add_argument("--quick", action="store_true", help="only fold 0 for model comparison")
    a = ap.parse_args()

    t0 = time.time()
    samples, y = load_hands(a.csv)
    print(f"loaded {len(y)} rows in {time.time()-t0:.1f}s")
    metrics = {"dataset_rows": int(len(y)), "folds": N_FOLDS, "gap_frames": GAP, "aug_copies": a.aug}

    # 1. random-row split (shown only as "not meaningful")
    perm = RNG.permutation(len(y)); cut = int(0.8 * len(y))
    Xtr, _ = featurise(samples, perm[:cut]); Xte, _ = featurise(samples, perm[cut:])
    sc = StandardScaler().fit(Xtr); m = make_mlp().fit(sc.transform(Xtr), y[perm[:cut]])
    metrics["random_split_acc"] = macro_acc(y[perm[cut:]], m.predict(sc.transform(Xte)))
    print("random-row split (leaky):", round(metrics["random_split_acc"], 4))

    # 2. blocked time split, model comparison
    folds = block_folds(y)
    use = folds[:1] if a.quick else folds
    comp = {"mlp": [], "knn": [], "logreg": []}
    all_y, all_p = [], []
    for fi, (tr, te) in enumerate(use):
        Xtr, src = featurise(samples, tr, n_aug=a.aug); ytr = y[src]
        Xte, _ = featurise(samples, te)
        sc = StandardScaler().fit(Xtr); Xtr_s, Xte_s = sc.transform(Xtr), sc.transform(Xte)
        mlp = make_mlp().fit(Xtr_s, ytr); p = mlp.predict(Xte_s)
        comp["mlp"].append(macro_acc(y[te], p)); all_y.append(y[te]); all_p.append(p)
        if fi == 0:
            comp["knn"].append(macro_acc(y[te], KNeighborsClassifier(5).fit(Xtr_s[::3], ytr[::3]).predict(Xte_s)))
            comp["logreg"].append(macro_acc(y[te], LogisticRegression(max_iter=400).fit(Xtr_s, ytr).predict(Xte_s)))
        print(f"fold {fi}: mlp {comp['mlp'][-1]:.4f}", {k: round(v[-1], 4) for k, v in comp.items() if v}, f"{time.time()-t0:.0f}s")
    yy, pp = np.concatenate(all_y), np.concatenate(all_p)
    metrics["blocked"] = {"model_comparison_fold0": {k: round(v[0], 4) for k, v in comp.items()},
                          "mlp_macro_acc_mean": round(float(np.mean(comp["mlp"])), 4),
                          "mlp_macro_acc_per_fold": [round(v, 4) for v in comp["mlp"]],
                          "per_letter": per_letter(yy, pp)}

    # 3. models: A = eraakash only; B = eraakash + extra signer(s) (shipped)
    def fit(samps, labels, idx):
        X, src = featurise(samps, idx, n_aug=a.aug)
        s_ = StandardScaler().fit(X)
        return s_, make_mlp().fit(s_.transform(X), labels[src])

    def evaluate(predict, path, name):
        """predict(X_raw) -> (probs, standardised X)."""
        d = np.load(path, allow_pickle=True)
        hs, yc = load_npz_hands(d)
        Xc = np.array([features(order_hands(h)) for h in hs])
        prob, Zc = predict(Xc); pc = prob.argmax(1)
        top3 = np.argsort(-prob, 1)[:, :3]
        attempted = int(round(len(yc) / float(d["detect_rate"])))
        r = {"source": str(d["source"]), "n": int(len(yc)),
             "macro_acc": round(macro_acc(yc, pc), 4),
             "macro_top3": round(float(np.mean([np.mean((top3[yc == c] == c).any(1)) for c in np.unique(yc)])), 4),
             "per_letter": per_letter(yc, pc),
             "confusion": confusion_matrix(yc, pc, labels=range(26)).tolist(),
             "detect_rate": round(float(d["detect_rate"]), 4),
             "photos_attempted": attempted,
             "end_to_end_micro_acc": round(float((pc == yc).sum()) / attempted, 4),
             "calibration": calibration_eval(prob, Zc, yc)}
        print(name, "acc", r["macro_acc"], "top3", r["macro_top3"], "e2e", r["end_to_end_micro_acc"], "cal", r["calibration"])
        return r

    def sk_predict(scaler, model):
        return lambda X: (model.predict_proba(scaler.transform(X)), scaler.transform(X))

    model_path = ROOT / "web/public/model/isl_mlp.json"

    def json_predict(X):
        mj = json.loads(model_path.read_text())
        return json_predict_proba(model_path, X), (X - np.array(mj["mean"])) / np.array(mj["scale"])

    scA, mA = fit(samples, y, np.arange(len(y)))
    metrics["model_A_eraakash_only"] = {}
    if a.dev and Path(a.dev).exists():
        metrics["model_A_eraakash_only"]["dev_priyavshah"] = evaluate(sk_predict(scA, mA), a.dev, "A on dev")
    if a.test and Path(a.test).exists():
        metrics["model_A_eraakash_only"]["test"] = evaluate(sk_predict(scA, mA), a.test, "A on test")

    sc, mlp = scA, mA
    metrics["model_B_shipped"] = {"train_sources": ["eraakash (CC BY-SA 4.0)"]}
    if a.dev and Path(a.dev).exists():
        ehs, ey = load_npz_hands(np.load(a.dev, allow_pickle=True))
        # weight the small second signer up so it isn't drowned out (50k vs ~1.2k rows)
        rep = max(1, len(y) // (8 * len(ey)))
        allS = samples + [h for h in ehs for _ in range(rep)]
        allY = np.concatenate([y, np.repeat(ey, rep)])
        sc, mlp = fit(allS, allY, np.arange(len(allY)))
        metrics["model_B_shipped"] = {"train_sources": ["eraakash (CC BY-SA 4.0)", "priyavshah (CC0)"], "extra_repeat": int(rep)}
    export_mlp(sc, mlp, model_path)
    metrics["model_B_shipped"]["evaluated_artifact"] = "web/public/model/isl_mlp.json (exported, rounded weights)"
    metrics["model_B_shipped"]["artifact_sha256"] = hashlib.sha256(model_path.read_bytes()).hexdigest()
    if a.test and Path(a.test).exists():
        metrics["model_B_shipped"]["test"] = evaluate(json_predict, a.test, "B on test")

    # 4. Starter set: the STARTER_N letters model A got most right on the DEV signer.
    #    Chosen without looking at the test signer; scored on the test signer with the
    #    exported model choosing among those letters only (the practice game does the same).
    devpl = metrics["model_A_eraakash_only"].get("dev_priyavshah", {}).get("per_letter")
    if devpl and a.test and Path(a.test).exists():
        starter = sorted(devpl, key=lambda k: -devpl[k])[:STARTER_N]
        sidx = sorted(LETTERS.index(c) for c in starter)
        hs, yc = load_npz_hands(np.load(a.test, allow_pickle=True))
        keep = np.isin(yc, sidx)
        prob, _ = json_predict(np.array([features(order_hands(h)) for h, k in zip(hs, keep) if k]))
        pr = np.array(sidx)[prob[:, sidx].argmax(1)]
        metrics["starter"] = {"letters": [LETTERS[i] for i in sidx], "rule": f"top {STARTER_N} letters by model A accuracy on the dev signer",
                              "scope": "photos where hands were detected; classifier restricted to the starter letters; guided acceptance and smoothing not included",
                              "test_macro_acc_within_set": round(macro_acc(yc[keep], pr), 4), "test_n": int(keep.sum()),
                              "test_per_letter_within_set": per_letter(yc[keep], pr)}
        print("starter", metrics["starter"]["letters"], metrics["starter"]["test_macro_acc_within_set"], metrics["starter"]["test_per_letter_within_set"])
    export_reference_poses(samples, y, ROOT / "web/public/model/ref_poses.json")
    print("exported model", f"{time.time()-t0:.0f}s")

    # fixtures for the TS parity test
    fx = []
    for i in RNG.choice(len(y), 6, replace=False):
        hs = order_hands(samples[i])
        f = features(hs)
        fx.append({"hands": [h.tolist() for h in hs], "features": f.tolist(),
                   "probs": mlp.predict_proba(sc.transform(f[None]))[0].tolist()})
    (ROOT / "ml/cache").mkdir(parents=True, exist_ok=True)
    (ROOT / "web/src/eval").mkdir(parents=True, exist_ok=True)
    (ROOT / "web/src/eval/fixtures.json").write_text(json.dumps(fx))
    (ROOT / "web/src/eval/metrics.json").write_text(json.dumps(metrics, indent=1))
    print(json.dumps({k: v for k, v in metrics.items() if k not in ("cross_source",)}, indent=1)[:1500])


if __name__ == "__main__":
    main()
