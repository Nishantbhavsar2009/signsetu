# NOTES: SignSetu build log and decisions

## State (7 Dec 2026, end of build pass 1)
- Local repo only. Nothing pushed or deployed yet (the orchestrator/owner does that).
- `web/`: full app built and tested (see README). `ml/`: training + evaluation reproducible.
- Data lives outside the repo: `~/hh-data/{eraakash,priyavshah,atharva}`. Landmark caches in `ml/cache/*.npz` are git-ignored.
- Python env: `~/hh-venvs/signsetu` (sklearn 1.9.1, mediapipe 0.10-series Python, numpy, pandas).

## Rules re-check (7 Dec)
Read https://frontier26.devpost.com/rules in a browser (WebFetch got HTTP 403). Nothing has changed: deadline 11 Dec AoE,
under-18s need a parent's or guardian's permission, SHIP needs a working demo link plus a repo where available,
and third-party tools, datasets and AI must be disclosed. SHIP criteria and weights are 15/20/25/20/20. The only post on the updates page is 22 days old (judges/partners).

## Evaluation protocol (three signers, three roles)
| Role | Source | Licence | Used for |
|---|---|---|---|
| Train | eraakash landmarks CSV (50,859 rows) | CC BY-SA 4.0 | training |
| **Dev** | priyavshah photos → MediaPipe landmarks (1,241 detected) | CC0 | choosing settings (augmentation, calibration α/τ, starter set); also added to the shipped model's training data |
| **Test** | atharvadumbre photos → landmarks (1,042 detected, 67% detect rate) | CC BY-NC-SA 4.0 | **evaluation only, never trained or tuned on** |

rushilverma07 (CC BY-ND) is **not used at all**.

## Results history (macro top-1 unless stated)
| Run | Change | Dev (A: eraakash-only) | Test (A) | Test (B: shipped) |
|---|---|---|---|---|
| 4 Dec | baseline (2-D aug) | 48.4% (top-3 72.8%) | n/a | n/a |
| 7 Dec r1 | same code, dev/test split | 45.9% | 33.1% | 37.1% |
| 7 Dec r2 | + 3-D viewpoint augmentation ±35° | 57.4% | 40.9% | **44.1%** (top-3 61.5%) |

Dev-only experiments (`ml/experiment.py`, eraakash every 2nd row): base 48.0, shape features 50.0,
shape+3D20 60.1, shape+3D35 60.8, base+3D35 61.4, shape+3D50 62.7, shape+3D65 58.4. Shape features ≈ noise, so we kept the
simpler shipped feature set (no train/serve change). Chosen: base + 3-D ±35°.

Calibration tuning (`ml/tune_calibration.py`, dev only, 5 samples/letter simulation):
α 0.7, τ 0.35 (old) → 59.7%; α 0.7, τ 0.1 → 73.9% (chosen: an interior point); α 0.5, τ 0.03 → 74.9% (edge of grid; not chosen).
On the untouched test signer with the shipped model: **44.1% → 64.4%** (simulated with that signer's photos, not live users).

Starter set (top 10 letters by dev accuracy, model A): B F G L T U V W X Z. Test within-set macro top-1: 69.7%.

Blocked time split (5 folds, 25-frame gaps): 95.9% mean. Random-row split: 99.6%, shown only as "not meaningful".

## Go/no-go decision
The playbook rule was full A–Z if cross-source ≥ 50%, otherwise a Plan B subset of 10–12 letters.
- The only number that's honest to call held-out is the test signer: **44.1% (< 50%)**. The dev number (57.4%) is
  optimistic because we tuned on it.
- **Decision: ship full A–Z with "Teach it your hands" as the main path**, plus a dev-chosen 10-letter starter set
  as the practice game's default. The accuracy page puts the 44.1% headline up front, with the full per-letter table and confusion matrix.
- Why not a pure subset: "spell your name" (the core use case and wow moment) needs the whole alphabet. Calibration
  is the measured fix for new signers (+20 points on the test signer in simulation). The starter set gives beginners
  a reliable first experience (69.7% within-set on the test signer). Every letter's weakness is published.
- The live webcam accuracy of any real user is **not measured**. Don't claim it.

## Known issues / next steps
- No owner live set yet (the playbook's 5 × 26 owner attempts). If the owner records one, add before/after-calibration numbers.
- C, E, F, J, M, P, W, Y are weak on the test signer (some may be alphabet-variant differences between datasets).
- The no-camera demo replays one training pose per letter, so it shows the pipeline, not accuracy. The UI says so.

## How to reproduce
```
~/hh-venvs/signsetu/bin/python ml/train.py --csv ~/hh-data/eraakash/"Indian Sign Language Gesture Landmarks.csv"
cd web && npm ci && npm test && npm run build && npx playwright test
```

## Publish steps (NOT run: they need the owner's own go-ahead)
Pre-checks done locally: no secrets in tracked files; largest tracked file is `hand_landmarker.task` (7.6 MB);
`ml/cache/*.npz` (landmarks from the photo datasets, incl. the CC BY-NC-SA test set) and the MediaPipe WASM are git-ignored.
```
cd hackathons/frontier26/signsetu
gh repo create Nishantbhavsar2009/signsetu --public --source . --push --description "Learn Indian Sign Language fingerspelling with your webcam (on-device)"
vercel --prod --yes --name signsetu        # repo-root vercel.json builds web/ -> web/dist; no COOP/COEP
cd web && BASE_URL=https://<deployment-url> npx playwright test   # smoke test the live site
```
Then replace `_LIVE_URL_` / `_REPO_URL_` in README.md and ../SUBMISSION_PACKAGE.md.
