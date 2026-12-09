import { drawRef, q, type View } from "../app";
import { guidedPick, restrictTo } from "../engine";
import { hit, newGame, skip, useHint, type GameState } from "../game";
import { ringSvg, setRing } from "../skeleton";
import { Smoother } from "../smoother";
import { STARTER_LETTERS } from "../starter";

const BEST_KEY = "signsetu.practice.best";
const ROUND_S = 60;

export const practiceView: View = {
  title: "Practice game",
  camera: true,
  mount(el, ctx) {
    const L = ctx.rec.letters;
    el.innerHTML = `
      <section class="card" aria-labelledby="pg-h">
        <h1 id="pg-h">Practice game</h1>
        <p class="muted">A letter appears. Sign it and hold it until the ring fills. Score 2 points per letter, or 1 point if you peeked at the hint.</p>
        <div id="setup">
          <fieldset style="border:0;padding:0;margin:0 0 12px">
            <legend style="font-weight:600;margin-bottom:6px">Letters</legend>
            <label style="font-weight:400"><input type="radio" name="pool" value="starter" checked /> Starter set (${STARTER_LETTERS.length} letters: ${STARTER_LETTERS.join(" ")})</label><br />
            <label style="font-weight:400"><input type="radio" name="pool" value="all" /> All 26 letters</label>
          </fieldset>
          <label style="font-weight:400"><input type="checkbox" id="untimed" /> Untimed (no ${ROUND_S}-second clock)</label>
          <div class="row" style="margin-top:12px">
            <button class="btn primary" id="b-start" type="button">Start</button>
          </div>
          <p class="small muted" id="best"></p>
          <p class="small muted">The starter set holds the 10 letters the model recognised best on our development data, a different signer from the training set. In a starter round the model only chooses among those 10 letters. Your own hands may differ, and "Teach it your hands" helps. See <a href="#/accuracy">how accurate this is</a>.</p>
        </div>
        <div id="play" hidden>
          <div class="game-top">
            <span class="pill" id="score">Score 0</span>
            <span class="pill" id="streak">Streak 0</span>
            <span class="pill" id="clock" role="timer" aria-live="off"></span>
          </div>
          <div class="count" id="count" aria-live="assertive" hidden></div>
          <div id="round">
            <p class="big-letter" id="letter" aria-live="polite"></p>
            <div style="display:flex;justify-content:center"><div class="ring-box">${ringSvg()}<div class="ring-letter" id="seen" aria-hidden="true"></div></div></div>
            <div class="ref" id="hint-box" hidden style="max-width:220px;margin:12px auto"><figure><canvas id="hint" width="200" height="200" role="img" aria-label="Hint"></canvas><figcaption>Hint (mirror view)</figcaption></figure></div>
            <div class="row" style="justify-content:center;margin-top:12px">
              <button class="btn" id="b-hint" type="button">Show hint</button>
              <button class="btn" id="b-skip" type="button">Skip</button>
              <button class="btn" id="b-end" type="button">End round</button>
            </div>
          </div>
        </div>
        <div id="over" hidden role="status"></div>
      </section>`;

    const setup = q(el, "#setup"), play = q(el, "#play"), over = q(el, "#over");
    const countEl = q(el, "#count"), round = q(el, "#round"), letterEl = q(el, "#letter"), seen = q(el, "#seen");
    const scoreEl = q(el, "#score"), streakEl = q(el, "#streak"), clock = q(el, "#clock");
    const hintBox = q(el, "#hint-box"), hintCanvas = q<HTMLCanvasElement>(el, "#hint"), ringBox = q(el, ".ring-box");
    const bestEl = q(el, "#best");
    const best = () => Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
    bestEl.textContent = best() ? `Your best timed score: ${best()}` : "";

    let g: GameState | null = null;
    let poolIdx: number[] = [];
    let phase: "setup" | "count" | "play" | "over" = "setup";
    let endAt = 0, timed = true;
    let timers: number[] = [];
    const smoother = new Smoother();

    const show = () => {
      if (!g) return;
      letterEl.textContent = g.current;
      letterEl.setAttribute("aria-label", `Sign ${g.current}`);
      scoreEl.textContent = `Score ${g.score}`;
      streakEl.textContent = `Streak ${g.streak}`;
      hintBox.hidden = !g.hintUsed;
      if (g.hintUsed) drawRef(hintCanvas, ctx.poses, g.current);
    };
    const finish = () => {
      if (!g) return;
      phase = "over";
      timers.forEach(clearTimeout); timers = [];
      play.hidden = true; over.hidden = false; setup.hidden = false;
      let msg = `Round over. Score ${g.score}: ${g.correct} correct, ${g.skipped} skipped, best streak ${g.bestStreak}.`;
      if (timed && g.score > best()) { localStorage.setItem(BEST_KEY, String(g.score)); msg += " New best!"; }
      over.innerHTML = `<p class="feedback good">${msg}</p>`;
      bestEl.textContent = best() ? `Your best timed score: ${best()}` : "";
      ctx.announce(msg);
    };
    const tickClock = () => {
      if (phase !== "play") return;
      if (!timed) { clock.textContent = "Untimed"; return; }
      const left = Math.max(0, Math.ceil((endAt - performance.now()) / 1000));
      clock.textContent = `${left}s left`;
      if (left === 10) ctx.announce("10 seconds left");
      if (left <= 0) { finish(); return; }
      timers.push(window.setTimeout(tickClock, 1000));
    };

    q(el, "#b-start").onclick = () => {
      if (ctx.source() !== "camera") { ctx.announce("Start the camera first."); over.hidden = false; over.innerHTML = `<p class="feedback">Start the camera first (button beside the video). The game needs your own hands, not the demo.</p>`; return; }
      const poolKind = (el.querySelector<HTMLInputElement>('input[name="pool"]:checked')?.value) ?? "starter";
      timed = !q<HTMLInputElement>(el, "#untimed").checked;
      g = newGame(poolKind === "all" ? L.slice() : STARTER_LETTERS.slice());
      poolIdx = g.pool.map((c) => L.indexOf(c));
      setup.hidden = true; over.hidden = true; play.hidden = false;
      round.hidden = true; countEl.hidden = false;
      phase = "count";
      let n = 3;
      const step = () => {
        if (n > 0) { countEl.textContent = String(n--); timers.push(window.setTimeout(step, 800)); return; }
        countEl.hidden = true; round.hidden = false; phase = "play";
        endAt = performance.now() + ROUND_S * 1000;
        smoother.reset(); show(); tickClock();
        q<HTMLButtonElement>(el, "#b-hint").focus();
      };
      step();
    };
    q(el, "#b-hint").onclick = () => { if (g && phase === "play") { g = useHint(g); show(); } };
    q(el, "#b-skip").onclick = () => { if (g && phase === "play") { g = skip(g); smoother.reset(); show(); } };
    q(el, "#b-end").onclick = () => { if (phase === "play") finish(); };

    return {
      onFrame(r, t) {
        if (phase !== "play" || !g) return;
        const target = L.indexOf(g.current);
        if (ctx.source() !== "camera") return;
        // like the published starter-set metric: the classifier only chooses among this round's letters
        const pick = r ? guidedPick(restrictTo(r.probs, poolIdx), target) : null;
        const st = smoother.push({ t, letter: pick ? pick.letter : null, conf: pick ? pick.p : 0 });
        seen.textContent = st.steady !== null ? L[st.steady] : "";
        setRing(ringBox, st.steady === target ? st.progress : 0, st.steadyConf);
        if (st.committed === target) {
          g = hit(g);
          smoother.reset();
          ctx.announce(`Correct. Next: ${g.current}`);
          show();
        }
      },
      destroy() { timers.forEach(clearTimeout); },
    };
  },
};
