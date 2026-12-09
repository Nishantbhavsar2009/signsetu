import { drawRef, esc, lettersOnly, q, type View } from "../app";
import { guidedPick, type Recognition } from "../engine";
import { drawHands, ringSvg, setRing } from "../skeleton";
import { Smoother } from "../smoother";

export const spellView: View = {
  title: "Spell",
  camera: true,
  mount(el, ctx) {
    const L = ctx.rec.letters;
    const initial = lettersOnly(ctx.params.get("word") ?? "").slice(0, 20);
    el.innerHTML = `
      <section class="card" aria-labelledby="spell-h">
        <h1 id="spell-h">Fingerspell in Indian Sign Language</h1>
        <p class="muted">Start the camera and hold a letter steady. When the ring fills, the letter is added. Lower your hands between repeated letters.</p>
        <div class="now">
          <div class="ring-box">${ringSvg()}<div class="ring-letter" id="cur" aria-hidden="true">·</div></div>
          <div>
            <p class="small muted" id="cur-text">Waiting for a hand…</p>
            <p class="small" style="margin-bottom:4px">Top guesses</p>
            <ul class="alts" id="alts" aria-label="Top three guesses"></ul>
          </div>
        </div>
      </section>
      <section class="card" aria-labelledby="word-h">
        <h2 id="word-h">Your word</h2>
        <p class="word" id="word"><span class="caret"></span></p>
        <div class="row">
          <button class="btn small-btn" id="b-space" type="button">Space</button>
          <button class="btn small-btn" id="b-del" type="button">Delete</button>
          <button class="btn small-btn" id="b-clear" type="button">Clear</button>
          <button class="btn small-btn" id="b-say" type="button">Read aloud</button>
        </div>
      </section>
      <section class="card" aria-labelledby="name-h">
        <h2 id="name-h">Spell your name</h2>
        <form id="name-form" class="row" style="justify-content:flex-start">
          <label for="name-in">Name or word</label>
          <input id="name-in" type="text" autocomplete="off" maxlength="20" placeholder="e.g. RIYA" value="${esc(initial)}" />
          <button class="btn primary" type="submit">Practise it</button>
          <button class="btn" type="button" id="b-demo-name">Watch a demo</button>
          <button class="btn" type="button" id="b-free" hidden>Back to free spelling</button>
        </form>
        <div id="guided" hidden>
          <ol class="target" id="target" aria-label="Letters to sign"></ol>
          <p id="guided-status" class="small" role="status"></p>
          <div class="ref">
            <figure><canvas id="ref-next" width="160" height="160" role="img" aria-label="Reference hand shape"></canvas><figcaption id="ref-next-cap">Next letter</figcaption></figure>
            <figure><canvas id="ref-you" width="160" height="160" role="img" aria-label="Your hand shape"></canvas><figcaption>Your hands now</figcaption></figure>
          </div>
          <p class="small muted">While you practise a word, only correct letters are added. Delete steps back one letter. Practice mode knows which letter you're aiming for. It accepts that letter when it's the model's first guess, or a close second guess. Reference shapes are drawn from real landmark recordings in the training data, as seen in a mirror.</p>
        </div>
      </section>`;

    const smoother = new Smoother();
    let word = "";
    let target = "";
    let pos = 0;
    const wordEl = q(el, "#word"), cur = q(el, "#cur"), curText = q(el, "#cur-text"), alts = q(el, "#alts");
    const ringBox = q(el, ".ring-box");
    const guided = q(el, "#guided"), targetEl = q(el, "#target"), gStatus = q(el, "#guided-status");
    const refNext = q<HTMLCanvasElement>(el, "#ref-next"), refYou = q<HTMLCanvasElement>(el, "#ref-you");
    const refCap = q(el, "#ref-next-cap");

    const guidedOn = () => target.length > 0;
    const renderWord = () => {
      if (guidedOn()) word = target.slice(0, pos);
      wordEl.innerHTML = `${esc(word)}<span class="caret"></span>`;
    };
    const renderTarget = () => {
      targetEl.innerHTML = [...target].map((c, i) =>
        `<li class="${i < pos ? "done" : i === pos ? "next" : ""}" aria-label="${c}${i < pos ? ", done" : i === pos ? ", next" : ""}">${c}</li>`).join("");
      if (pos < target.length) {
        const c = target[pos];
        refCap.textContent = `Next letter: ${c}`;
        refNext.setAttribute("aria-label", `Reference hand shape for ${c}`);
        drawRef(refNext, ctx.poses, c);
      }
    };
    const freeBtn = q<HTMLButtonElement>(el, "#b-free");
    const nameIn = q<HTMLInputElement>(el, "#name-in");
    const startGuided = (w: string) => {
      target = lettersOnly(w).slice(0, 20);
      pos = 0;
      smoother.reset();
      guided.hidden = target.length === 0;
      freeBtn.hidden = target.length === 0;
      word = "";
      renderWord();
      if (!target) return;
      gStatus.textContent = ctx.source() ? `Sign ${target[0]}.` : "Start the camera (or watch a demo) to begin.";
      gStatus.className = "small";
      renderTarget();
    };

    const afterGuidedEdit = () => {
      if (!guidedOn()) return;
      renderTarget();
      gStatus.textContent = `Sign ${target[pos]}.`;
      gStatus.className = "small";
    };
    q(el, "#b-space").onclick = () => { if (guidedOn()) return; word += " "; renderWord(); smoother.forgetLast(); };
    q(el, "#b-del").onclick = () => {
      if (guidedOn()) { pos = Math.max(0, pos - 1); afterGuidedEdit(); } else word = word.slice(0, -1);
      renderWord(); smoother.forgetLast();
    };
    q(el, "#b-clear").onclick = () => {
      if (guidedOn()) { pos = 0; afterGuidedEdit(); } else word = "";
      renderWord(); smoother.forgetLast();
    };
    freeBtn.onclick = () => { startGuided(""); nameIn.focus(); };
    // Read aloud only with a voice that runs on this device (some browser voices are cloud services).
    const sayBtn = q<HTMLButtonElement>(el, "#b-say");
    const localVoice = () => ("speechSynthesis" in window
      ? speechSynthesis.getVoices().find((v) => v.localService && v.lang.toLowerCase().startsWith("en")) ?? null : null);
    sayBtn.onclick = () => {
      const v = localVoice();
      if (!v) { ctx.announce("No on-device voice is available in this browser, so Read aloud is off."); sayBtn.disabled = true; sayBtn.title = "No on-device voice available"; return; }
      if (!word.trim()) return;
      const u = new SpeechSynthesisUtterance(word.trim().toLowerCase());
      u.voice = v; u.lang = v.lang;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    };
    q<HTMLFormElement>(el, "#name-form").onsubmit = (e) => { e.preventDefault(); startGuided(nameIn.value); };
    q(el, "#b-demo-name").onclick = () => {
      const w = lettersOnly(nameIn.value) || "NAMASTE";
      nameIn.value = w;
      startGuided(w);
      word = ""; renderWord();
      ctx.startDemo(w);
    };
    if (initial) startGuided(initial);

    return {
      onFrame(r: Recognition | null, t: number) {
        const tgt = pos < target.length ? L.indexOf(target[pos]) : null;
        let letter: number | null = null, conf = 0;
        if (r) {
          const pick = guidedPick(r.probs, target ? tgt : null);
          letter = pick.letter; conf = pick.p;
          alts.innerHTML = r.top.map((g) => `<li>${L[g.letter]} ${(g.p * 100).toFixed(0)}%</li>`).join("");
          if (!guided.hidden) drawHands(refYou, r.hands, { fit: true, mirror: true });
        } else {
          alts.innerHTML = "";
          if (!guided.hidden) drawHands(refYou, [], {});
        }
        const st = smoother.push({ t, letter, conf });
        cur.textContent = st.steady !== null ? L[st.steady] : r ? L[r.top[0].letter] : "·";
        cur.style.opacity = st.steady !== null ? "1" : "0.45";
        setRing(ringBox, st.progress, st.steadyConf);
        curText.textContent = !r ? "No hand in view" : st.blockedRepeat ? "Lower your hands to repeat this letter" :
          st.steady !== null ? `Holding ${L[st.steady]}…` : "Hold the shape steady";

        if (st.committed !== null) {
          const c = L[st.committed];
          if (!guidedOn()) { word += c; renderWord(); }
          if (guidedOn() && pos < target.length) {
            if (c === target[pos]) {
              pos++;
              renderWord();
              renderTarget();
              if (pos === target.length) {
                gStatus.textContent = `Done! You spelled ${target}. Type another word to keep going.`;
                gStatus.className = "small feedback good";
                ctx.announce(`${c}. Done, you spelled ${target}.`);
              } else {
                gStatus.textContent = `Good, ${c}. Now sign ${target[pos]}.`;
                gStatus.className = "small feedback good";
                ctx.announce(`${c}. Next: ${target[pos]}`);
              }
            } else {
              gStatus.textContent = `That looked like ${c}, not ${target[pos]}. Compare your hands with the reference below and try again.`;
              gStatus.className = "small feedback";
              ctx.announce(`That looked like ${c}. Try ${target[pos]} again.`);
            }
          } else {
            ctx.announce(c);
          }
        }
      },
    };
  },
};
