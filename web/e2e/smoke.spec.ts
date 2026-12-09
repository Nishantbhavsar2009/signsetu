import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ROUTES = ["/#/", "/#/practice", "/#/teach", "/#/family", "/#/accuracy", "/#/about"];

test("model and reference shapes load, no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const model = page.waitForResponse((r) => r.url().endsWith("/model/isl_mlp.json"));
  await page.goto("/");
  expect((await model).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Fingerspell in Indian Sign Language" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start camera" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("no-camera demo spells NAMASTE through the real pipeline", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "No camera? Watch a demo" }).click();
  await expect(page.locator("#source-badge")).toContainText("Demo");
  await expect(page.locator("#word")).toHaveText("NAMASTE", { timeout: 25_000 });
});

test("spell-your-name with fixture landmarks: right letter advances, wrong letter gives feedback", async ({ page }) => {
  await page.goto("/?test#/?word=AB");
  await expect(page.locator("#target li")).toHaveCount(2);
  const feed = async (letter: string | null, ms: number, t0: number) =>
    page.evaluate(({ letter, ms, t0 }) => {
      const s = (window as any).__signsetu;
      for (let t = t0; t < t0 + ms; t += 33) s.feed(letter ? s.poses[letter] : [], t);
    }, { letter, ms, t0 });
  await feed("A", 1200, 0);
  await expect(page.locator("#target li").first()).toHaveClass(/done/);
  await feed(null, 600, 1200);
  await feed("O", 1200, 1800); // wrong letter
  await expect(page.locator("#guided-status")).toContainText("not B");
  await expect(page.locator("#word")).toHaveText("A"); // wrong letters never enter the transcript
  await feed(null, 600, 3000);
  await feed("B", 1200, 3600);
  await expect(page.locator("#guided-status")).toContainText("Done! You spelled AB");
  await expect(page.locator("#word")).toHaveText("AB");
  // Delete steps the guided progress back in sync with the transcript
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("#word")).toHaveText("A");
  await expect(page.locator("#target li.next")).toHaveText("B");
});

test("skip link focuses the content without changing the route", async ({ page }) => {
  await page.goto("/#/accuracy");
  await page.waitForSelector("#view h1");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator("#acc-h")).toBeVisible();
  expect(page.url()).toContain("#/accuracy");
});

test("Content Security Policy blocks MediaPipe's metrics endpoint", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const violation = new Promise<string>((res) => document.addEventListener("securitypolicyviolation",
      (e) => res(`${e.violatedDirective} ${e.blockedURI}`), { once: true }));
    await fetch("https://odml.pa.googleapis.com/v1/log", { method: "POST", body: "x" }).catch(() => undefined);
    return Promise.race([violation, new Promise<string>((r) => setTimeout(() => r("no violation"), 3000))]);
  });
  expect(result).toMatch(/^connect-src https:\/\/odml\.pa\.googleapis\.com/);
});

test("camera starts with a fake device and the hand tracker loads", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "fake camera flags are Chromium-only");
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera" }).click();
  await expect(page.locator("#hand-status")).toHaveText(/No hand in view|Looking for hands/, { timeout: 45_000 });
  await expect(page.locator("#video")).toHaveAttribute("playsinline", "");
  await page.getByRole("button", { name: "Stop camera" }).click();
  await expect(page.locator("#hand-status")).toHaveText("Camera off");
});

test("accuracy page shows the held-out headline, table and confusion matrix", async ({ page }) => {
  await page.goto("/#/accuracy");
  await expect(page.locator(".headline")).toHaveText(/\d+\.\d%/);
  await expect(page.locator("table.cm tbody tr")).toHaveCount(26);
  await expect(page.getByText("Not meaningful.")).toBeVisible();
});

for (const r of ROUTES) {
  test(`axe: no accessibility violations on ${r}`, async ({ page }) => {
    await page.goto(r);
    await page.waitForSelector("#view h1");
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(res.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

test("service worker carries its own build version and precaches the model", async ({ page, request }) => {
  const sw = await (await request.get("/sw.js")).text();
  expect(sw).not.toContain("__PRECACHE__");
  expect(sw).toMatch(/"version":"[0-9a-f]{12}"/);
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cached = await page.waitForFunction(async () => {
    const keys = await caches.keys();
    for (const k of keys) if (await (await caches.open(k)).match("/model/hand_landmarker.task")) return true;
    return false;
  }, null, { timeout: 30_000 });
  expect(await cached.jsonValue()).toBe(true);
});
