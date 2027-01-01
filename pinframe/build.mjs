// Recreate a one-file source with the layout of jinsb 2.6.0 make_source.py --inline.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const dir = fileURLToPath(new URL(".", import.meta.url));
const load = p => readFileSync(join(dir, p), "utf8");
const src = JSON.parse(load("source/source.json"));
const folder = "source/tweaks/PinFrame/";
const manifest = JSON.parse(load(folder + "package.json"));
const fields = ["id","name","version","author","description","section","only","app","prefs"];
const pkg = Object.fromEntries(fields.filter(k => k in manifest).map(k => [k, manifest[k]]));
pkg.script = load(folder + "tweak.js");
if (!pkg.id || !pkg.name || !pkg.version || Buffer.byteLength(pkg.script) > 0x30000) throw Error("Invalid package");
new Function("__scope", "with (__scope) {"+pkg.script+"\n}");
src.packages = [pkg];
writeFileSync(join(dir, "repo.json"), JSON.stringify(src, null, 1));
console.log(pkg.name + " " + pkg.version + "  →  repo.json");
