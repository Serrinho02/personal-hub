/** Copia i font di Excalidraw in public/excalidraw così l'editor funziona offline (nessun CDN). */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "node_modules/@excalidraw/excalidraw/package.json"), "utf8"));
const target = join(root, "public", "excalidraw");
const stamp = join(target, "VERSION");
if (existsSync(stamp) && readFileSync(stamp, "utf8").trim() === pkg.version) process.exit(0);
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
// Xiaolai (caratteri cinesi, ~10 MB) non serve
cpSync(join(root, "node_modules/@excalidraw/excalidraw/dist/prod/fonts"), join(target, "fonts"), {
  recursive: true,
  filter: (src) => !src.includes("Xiaolai"),
});
writeFileSync(stamp, pkg.version + "\n");
console.log(`Font di Excalidraw ${pkg.version} pronti in public/excalidraw`);
