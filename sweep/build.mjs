import { readFileSync, writeFileSync } from "node:fs";
const file = path => new URL(path, import.meta.url);
const read = path => readFileSync(file(path), "utf8");
const root = "source/tweaks/Sweep/";
const repo = JSON.parse(read("source/source.json"));
const pkg = JSON.parse(read(root + "package.json"));
pkg.script = read(root + "tweak.js");
if (!/^[a-z0-9][a-z0-9._-]{0,99}$/i.test(pkg.id) || !pkg.version || pkg.name !== repo.name ||
    !pkg.script.trim() || Buffer.byteLength(pkg.script) > 0x30000) throw Error("Invalid package");
new Function("__scope", "with (__scope) {" + pkg.script + "\n}");
repo.packages = [pkg];
writeFileSync(file("repo.json"), JSON.stringify(repo, null, 1));
console.log(pkg.name, pkg.version, "→ repo.json");
