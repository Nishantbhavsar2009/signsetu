import { esc, lettersOnly, q, type View } from "../app";

const KEY = "signsetu.family.names";
// Everyday words a family might fingerspell while learning. These are FINGERSPELLING
// practice words only; most have their own ISL signs, which we point people to.
const WORDS = ["MAA", "PAPA", "DIDI", "BHAI", "NANI", "DADI", "PANI", "KHANA", "GHAR", "SCHOOL", "DOCTOR", "HELP"];

export const familyView: View = {
  title: "Family card",
  camera: false,
  mount(el) {
    const saved = localStorage.getItem(KEY) ?? "";
    el.innerHTML = `
      <section class="card no-print" aria-labelledby="f-h">
        <h1 id="f-h">Family card</h1>
        <p>Make a printable card for the hearing people around a Deaf family member: the names to practise fingerspelling first, everyday words, and a few habits that make conversations easier.</p>
        <form id="f-form" class="row" style="justify-content:flex-start">
          <label for="f-names">Names (comma separated)</label>
          <input id="f-names" type="text" maxlength="120" autocomplete="off" placeholder="e.g. Riya, Arjun, Nani" value="${esc(saved)}" />
          <button class="btn primary" type="submit">Update card</button>
          <button class="btn" type="button" id="f-print">Print card</button>
        </form>
        <p class="small muted">Names are kept only in this browser.</p>
      </section>
      <article class="phrase-card" aria-labelledby="pc-h">
        <h2 id="pc-h">Our family is learning Indian Sign Language</h2>
        <h3>1. Fingerspell our names</h3>
        <p id="pc-names"></p>
        <h3>2. Everyday words to fingerspell</h3>
        <p>${WORDS.map((w) => `<a class="word-chip" href="#/?word=${w}" aria-label="Practise ${w}">${w}</a>`).join(" ")}</p>
        <p style="font-size:.9rem">Fingerspelling is for names and words without a sign. Most everyday words have their own ISL sign: learn those from the <a href="https://islrtc.nic.in/" target="_blank" rel="noopener">Indian Sign Language Research and Training Centre (ISLRTC)</a> and from Deaf people themselves.</p>
        <h3>3. Habits that help</h3>
        <ul>
          <li>Get attention gently: wave in view, or tap a shoulder lightly.</li>
          <li>Face the person. Keep your face and hands in good light, not against a bright window.</li>
          <li>Facial expression is part of signing. Keep your face visible.</li>
          <li>If you don't know a sign, fingerspell it, write it down, or point. Be patient and check you've understood.</li>
          <li>Include them in family conversations: tell them what's being said, don't just say it was "nothing important".</li>
        </ul>
        <p style="font-size:.85rem;color:#444">Made with SignSetu, a practice tool. It isn't a substitute for learning ISL from Deaf teachers.</p>
      </article>`;

    const namesIn = q<HTMLInputElement>(el, "#f-names"), namesOut = q(el, "#pc-names");
    const render = () => {
      const names = namesIn.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8);
      namesOut.innerHTML = names.length
        ? names.map((n) => {
            const w = lettersOnly(n);
            return w ? `<a class="word-chip" href="#/?word=${w}" aria-label="Practise ${esc(w)}">${esc(w.split("").join(" "))}</a>` : "";
          }).join(" ")
        : `<span style="color:#555">Add your family's names above.</span>`;
    };
    q<HTMLFormElement>(el, "#f-form").onsubmit = (e) => { e.preventDefault(); localStorage.setItem(KEY, namesIn.value); render(); };
    q(el, "#f-print").onclick = () => window.print();
    render();
    return {};
  },
};
