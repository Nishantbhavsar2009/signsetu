// Post-build: list every file in dist/ for the service worker to precache.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const skip = new Set(["sw.js", "precache.json"]);
const files = [];
const hash = createHash("sha256");
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const rel = relative(dist, p).split(sep).join("/");
    if (skip.has(rel) || rel.endsWith(".map")) continue;
    files.push(rel === "index.html" ? "/" : "/" + rel);
    hash.update(rel).update(readFileSync(p));
  }
})(dist);
files.push("/index.html");
const version = hash.digest("hex").slice(0, 12);
writeFileSync(join(dist, "precache.json"), JSON.stringify({ version, files }));
console.log(`precache.json: ${files.length} files, version ${version}`);
