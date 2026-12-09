// Post-build: list every file in dist/ and write the list + a content hash into
// dist/sw.js, so each build produces a byte-different service worker.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const skip = new Set(["sw.js"]);
const files = [];
const hash = createHash("sha256");
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const rel = relative(dist, p).split(sep).join("/");
    if (skip.has(rel) || rel.endsWith(".map") || rel.startsWith("licenses/")) continue;
    files.push(rel === "index.html" ? "/" : "/" + rel);
    hash.update(rel).update(readFileSync(p));
  }
})(dist);
files.push("/index.html");
const version = hash.digest("hex").slice(0, 12);
const swPath = join(dist, "sw.js");
const sw = readFileSync(swPath, "utf8");
const marker = /\/\*__PRECACHE__\*\/ \{[^}]*\}/;
if (!marker.test(sw)) throw new Error("sw.js precache marker not found");
writeFileSync(swPath, sw.replace(marker, JSON.stringify({ version, files })));
console.log(`sw.js precache: ${files.length} files, version ${version}`);
