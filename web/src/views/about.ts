import type { View } from "../app";

export const aboutView: View = {
  title: "About",
  camera: false,
  mount(el) {
    el.innerHTML = `
      <section class="card" aria-labelledby="ab-h">
        <h1 id="ab-h">About SignSetu</h1>
        <p><b>Setu</b> means bridge. SignSetu is a small bridge between hearing people and Indian Sign Language (ISL).</p>
        <h2>The problem</h2>
        <p>Many Deaf children in India grow up in hearing families where few people sign. Fingerspelling (names, places, and words without a sign) is one of the first things a hearing parent, sibling, classmate or teacher can learn. Most sign-recognition demos online are for American Sign Language, which uses a different, mostly one-handed alphabet. ISL fingerspelling is largely two-handed, and practice tools that give instant feedback on it are rare.</p>
        <h2>Who it's for</h2>
        <p>A hearing teenager or parent who wants to fingerspell their family's names and everyday words, and to practise between lessons with Deaf teachers.</p>
        <h2>How it works</h2>
        <ol>
          <li><b>Hand landmarks in your browser.</b> Google's MediaPipe Hand Landmarker (WebAssembly) finds 21 points on each hand in every video frame.</li>
          <li><b>Features.</b> Each hand is centred on the wrist and scaled by palm size. Hands are ordered left to right on screen, and the distances between the two hands' fingertips are added. That makes 154 numbers. Python computes the same features at training time, and a test checks that both versions agree.</li>
          <li><b>Classifier.</b> A small neural network (about 30k weights, a 0.25 MB JSON file) turns those numbers into a probability for each letter. It runs in plain JavaScript.</li>
          <li><b>Smoothing.</b> A letter is added only after it has been the steady majority guess for about 0.65 seconds. To repeat a letter (like the N in ANNA), lower your hands first.</li>
          <li><b>Teach it your hands.</b> Your own samples feed a nearest-neighbour layer that re-weights the model's guesses toward how you sign.</li>
        </ol>
        <h2>Privacy</h2>
        <p>Camera frames are processed in your browser. No video, image or landmark is uploaded, and there's no app backend, account or analytics of our own. The MediaPipe library normally sends usage metrics to Google. SignSetu blocks that with a Content Security Policy that only allows connections back to this site. "Read aloud" uses only a voice that runs on your device; if your browser has none, the button stays off. Calibration samples and family names stay in your browser's local storage. Once the first visit has finished caching (about 23 MB), the app also works offline.</p>
        <h2>Credits and licences</h2>
        <ul>
          <li>Training data: <a href="https://www.kaggle.com/datasets/eraakash/indian-sign-language-hand-landmarks-dataset" target="_blank" rel="noopener">Indian Sign Language Hand Landmarks Dataset</a> by eraakash (CC BY-SA 4.0). Also used: <a href="https://www.kaggle.com/datasets/priyavshah/indian-sign-language-alphabet-dataset-az" target="_blank" rel="noopener">ISL alphabet A–Z</a> by priyavshah (CC0). We extracted hand landmarks from its photos; no photos are shipped.</li>
          <li>Test only, never trained on: <a href="https://www.kaggle.com/datasets/atharvadumbre/indian-sign-language-islrtc-referred" target="_blank" rel="noopener">ISL (ISLRTC referred)</a> by atharvadumbre (CC BY-NC-SA 4.0).</li>
          <li>Model weights (<code>isl_mlp.json</code>) and reference shapes: CC BY-SA 4.0, adapted from the eraakash dataset (normalised and used for training).</li>
          <li><a href="https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker" target="_blank" rel="noopener">MediaPipe Tasks Vision</a> and the hand_landmarker model: Apache-2.0, © Google.</li>
          <li>SignSetu code: MIT.</li>
          <li>Reference hand shapes are drawn from real landmark rows in the training data. No chart images are copied.</li>
          <li>Licence texts shipped with this app: <a href="/licenses/DATA-ATTRIBUTION.txt">data and model attribution</a> · <a href="/licenses/mediapipe-LICENSE.txt">MediaPipe Apache-2.0 licence</a> · <a href="/licenses/mediapipe-NOTICE.txt">MediaPipe NOTICE</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</li>
        </ul>
        <h2>AI disclosure</h2>
        <p>Built with Claude Code and Codex (AI coding assistants). The student builder directed the project and reviewed the code; automated tests cover the pipeline. The letter classifier was trained by us on the datasets above. No generative AI runs inside the app.</p>
      </section>`;
    return {};
  },
};
