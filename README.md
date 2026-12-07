# SignSetu: learn Indian Sign Language fingerspelling with your webcam

**Live demo:** _LIVE_URL_ (to be added at deploy) · **Code:** _REPO_URL_ · Built for FRONTIER//26 (SHIP track)

Sign letters to your webcam and watch your name spell itself, letter by letter. SignSetu recognises the
**Indian Sign Language (ISL)** manual alphabet, which is largely two-handed and different from the ASL alphabet
most sign-language demos use. Everything runs in your browser: no video, image or landmark is uploaded.

## The problem
Many Deaf children in India grow up in hearing families where few people sign. Fingerspelling (names, places,
and words without a sign) is one of the first things a hearing parent, sibling, classmate or teacher can learn.
Practice tools that give instant feedback mostly cover American Sign Language, not ISL.

## Who it's for
A hearing teenager or parent who wants to fingerspell their family's names and everyday words, and to practise
between lessons with Deaf teachers. It's a practice tool, not an interpreter.

## What it does
- **Live letter recognition** with a confidence ring. A letter is added once you hold it steady for about 0.65 s.
- **Spell your name:** type a name, then sign it. A wrong shape shows the reference hand shape beside your own hands.
- **Teach it your hands:** record 5 samples of any letter. Only landmark numbers go into `localStorage`, never images.
  A nearest-neighbour layer then re-weights the model's guesses toward how *you* sign.
- **Practice game:** 60-second rounds (or untimed), with hints, streaks and a best score. It starts with a
  10-letter starter set chosen from development data.
- **Family card:** a printable card with your family's names, everyday words to fingerspell, and habits for
  communicating with a Deaf family member. It links to ISLRTC for real signs.
- **"How accurate is this?"** page: the honest numbers below, a per-letter table and a confusion matrix.
- **No camera?** A demo replays recorded dataset landmarks through the same pipeline (labelled as a demo).
- Works **offline** after the first visit (service worker). Keyboard and screen-reader friendly, mobile layout,
  iOS `playsinline`.

## How it works
```
webcam ─▶ MediaPipe Hand Landmarker (WASM, in browser, 2 hands × 21 points)
       ─▶ features: wrist-centred, palm-scaled, hands ordered by screen x, two-hand fingertip distances (154 numbers)
       ─▶ MLP 154→128→64→26 (plain JS, weights as 0.25 MB JSON)
       ─▶ optional calibration kNN over your own samples
       ─▶ smoother: 8-frame vote + 0.65 s hold → letter commits
```
- Training (`ml/train.py`, scikit-learn) and the browser share the feature code. `ml/features.py` and `web/src/features.ts`
  are checked against each other by a fixture test. The browser forward pass is also checked against sklearn's probabilities.
- Augmentation: mirroring, aspect ratio, in-plane rotation, **3-D viewpoint rotation (±35°)**, and randomly
  dropping one hand (MediaPipe often loses a hand when two overlap).

## Honest accuracy
Three different sources with three roles. The test signer was **never** used for training or for choosing settings.

| Test | Macro top-1 |
|---|---|
| Random rows of the training dataset | 99.6%, **not meaningful** (neighbouring frames are near-copies) |
| Blocked time split, same dataset (5 folds, 25-frame gaps) | 95.9% |
| Development signer (priyavshah photos), eraakash-only model | 57.4% (optimistic: we tuned on it) |
| Test signer (atharvadumbre photos), eraakash-only model | 40.9% |
| **Test signer, shipped model** | **44.1%** (top-3: 61.5%) |
| Test signer, shipped model, 10-letter starter set (B F G L T U V W X Z) | 69.7% within the set |
| Test signer after "Teach it your hands" (5 samples/letter, simulated with that signer's photos) | 64.4% |

**Headline: 44.1% macro top-1 on a signer the model never saw.** New signers are hard: strong letters (O, V, A, I)
score above 85%, while C, E, F, J, M, P, W and Y are often wrong. That's why personal calibration is the main path, not an extra.
Live webcam accuracy for real users hasn't been measured. Full numbers: `web/src/eval/metrics.json` and the in-app page.
Decision log: [`NOTES.md`](NOTES.md).

**Limits:** static poses only (moving letters such as J are approximate); one version of the two-handed alphabet
(regional variants exist); overlapping hands are hard for MediaPipe; few signers in the training data.

## Run it
```bash
cd web
npm ci
npm run dev          # http://localhost:5173 (camera works on localhost)
npm test             # unit tests (vitest)
npm run build && npx playwright test   # smoke tests vs `vite preview`, incl. axe
```
Retrain (data downloaded separately from Kaggle, see credits):
```bash
python ml/extract_images.py --root <priyavshah images> --model web/public/model/hand_landmarker.task --source "priyavshah (CC0)" --out ml/cache/priyavshah.npz
python ml/extract_images.py --root <atharva images> ... --out ml/cache/atharva.npz
python ml/train.py --csv "<eraakash>/Indian Sign Language Gesture Landmarks.csv"
```
Deploy: static Vite build. `vercel.json` at the repo root builds `web/` into `web/dist`. There are no COOP/COEP headers (not needed).

## Credits and licences
- **Code:** MIT (see `LICENSE`).
- **Model weights** (`web/public/model/isl_mlp.json`), reference poses and test fixtures: **CC BY-SA 4.0**, derived from
  the [Indian Sign Language Hand Landmarks Dataset](https://www.kaggle.com/datasets/eraakash/indian-sign-language-hand-landmarks-dataset)
  by eraakash (CC BY-SA 4.0).
- Extra training + development data: [ISL alphabet A–Z](https://www.kaggle.com/datasets/priyavshah/indian-sign-language-alphabet-dataset-az)
  by priyavshah (CC0). We extracted landmarks only. No photos are in this repo.
- Test data only, never trained on: [ISL (ISLRTC referred)](https://www.kaggle.com/datasets/atharvadumbre/indian-sign-language-islrtc-referred)
  by atharvadumbre (CC BY-NC-SA 4.0), used non-commercially for evaluation. No photos or landmarks from it are in this repo.
- [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) and `hand_landmarker.task`: Apache-2.0, © Google.
- Reference hand shapes are drawn from dataset landmarks. No chart images are copied.

## AI disclosure
Built with **Claude Code and Codex** (AI coding assistants). The student builder directed the project and reviewed the code; automated tests cover the pipeline.
The letter classifier was trained by us on the datasets above. No generative AI runs inside the app, and no data is sent anywhere.
