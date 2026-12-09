# SignSetu: learn Indian Sign Language fingerspelling with your webcam

**Live demo:** https://signsetu-gamma.vercel.app (to be added at deploy) · **Code:** https://github.com/Nishantbhavsar2009/signsetu · Built for FRONTIER//26 (SHIP track)

Sign letters to your webcam and watch your name spell itself, letter by letter. SignSetu recognises the
**Indian Sign Language (ISL)** manual alphabet, which is largely two-handed and different from the ASL alphabet
most sign-language demos use. Hand tracking and recognition run in your browser: no video, image or landmark is uploaded.
Recognition varies a lot between signers (see the honest numbers below).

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
- **Teach it your hands:** record 5 samples of a letter. Each sample is 154 numbers derived from your hand landmarks, kept
  in `localStorage` (never images). A nearest-neighbour layer pulls the model's guess toward a letter when your hand
  looks like one of your own samples. This works with a single taught letter too.
- **Practice game:** 60-second rounds (or untimed), with hints, streaks and a best score. It starts with a
  10-letter starter set chosen from development data; in a starter round the model only chooses among those letters.
- **Family card:** a printable card with your family's names, everyday words to fingerspell, and habits for
  communicating with a Deaf family member. It links to ISLRTC for real signs.
- **"How accurate is this?"** page: the honest numbers below, a per-letter table and a confusion matrix.
- **No camera?** A demo replays recorded dataset landmarks through the same pipeline (labelled as a demo).
- Works **offline** once the first visit has finished caching (service worker, versioned per build). Keyboard and
  screen-reader friendly, mobile layout, iOS `playsinline`.
- **Privacy:** no app backend, account or analytics. MediaPipe's built-in usage-metrics upload to Google is blocked by
  a `connect-src 'self'` Content Security Policy, and an e2e test checks the block. "Read aloud" only uses an on-device voice.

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
Three different sources with three roles: **train** (eraakash), **development** (priyavshah: used to choose settings,
and added to the shipped model's training data), and **held-out test** (atharvadumbre: never trained on, never used to
choose settings). The sources don't record signer IDs, so we say "held-out source" rather than "unseen signer".
All shipped-model numbers are computed on the exported file the app serves (`isl_mlp.json`, sha256 `b96d3842aea2…`).

| Test | Macro top-1 |
|---|---|
| Random rows of the training dataset | 99.6%, **not meaningful** (neighbouring frames are near-copies) |
| Blocked time split, same dataset (5 folds, 25-frame gaps) | 95.9% |
| Development source, eraakash-only model | 57.4% (optimistic: we tuned on it) |
| Held-out source, eraakash-only model | 40.9% |
| **Held-out source, shipped model** | **44.0%** (top-3: 61.5%) |
| Same, counting photos where MediaPipe found no hand as failures (micro, 1,560 photos tried) | 29.2% |
| Held-out source, 10-letter starter set (B F G L T U V W X Z), model choosing among those 10 only | 69.7% (but F 0%, W 7%) |

**Headline: 44.0% macro top-1 on 1,042 held-out-source photos where hands were detected** (hands were found in 67% of
the photos tried). Strong letters (O, V, A, I) score above 85%. C, E, F, J, M, P, W and Y are mostly wrong.
Live webcam accuracy for real users **has not been measured**.

**"Teach it your hands" (simulated on the held-out photos, 10 repeats, duplicate photos grouped so none is both taught and tested):**
- Teach 5 samples of **every** letter (130 samples): 43.9% → **61.1%**.
- Teach 5 samples of **only 5 letters**: those letters 42.3% → **67.8%**, but untaught letters drop 44.3% → 37.1%
  (some of their photos get pulled toward taught letters). Tip in the app: if one letter is mistaken for another, teach both.
- Calibration settings (α 0.85, τ 0.2) were tuned on the development source only (`ml/tune_calibration.py`).

**Go/no-go:** the plan said full A–Z only if held-out accuracy reached 50%. It didn't (44.0%). We still ship A–Z,
because spelling a name needs every letter. Calibration is the main path for new signers, the practice game defaults
to the starter set, and every weakness is published. See [`NOTES.md`](NOTES.md).

**Limits:** static poses only (moving letters such as J are approximate); one version of the two-handed alphabet
(regional variants exist); overlapping hands are hard for MediaPipe; few signers in the training data; photo-based
evaluation (IMAGE mode, detection threshold 0.3) isn't the same as live VIDEO-mode tracking (threshold 0.5).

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
python ml/extract_images.py --root <priyavshah images> --model web/public/model/hand_landmarker.task --per-letter 50 \
  --source "priyavshah/indian-sign-language-alphabet-dataset-az (CC0)" --out ml/cache/priyavshah.npz
python ml/extract_images.py --root <atharva images> --model web/public/model/hand_landmarker.task --per-letter 60 \
  --source "atharvadumbre/indian-sign-language-islrtc-referred (CC BY-NC-SA 4.0, evaluation only)" --out ml/cache/atharva.npz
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
- Licence texts ship with the app in `web/public/licenses/` (data attribution, MediaPipe LICENSE and NOTICE).

## AI disclosure
Built with **Claude Code and Codex** (AI coding assistants). The student builder directed the project and reviewed the code; automated tests cover the pipeline.
The letter classifier was trained by us on the datasets above. No generative AI runs inside the app.
