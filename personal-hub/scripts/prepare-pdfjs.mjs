/** Copia in public/pdfjs i dati di pdf.js (font standard, cmap, decoder wasm) così i PDF si aprono offline. */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules/pdfjs-dist");
const pkg = JSON.parse(readFileSync(join(src, "package.json"), "utf8"));
const target = join(root, "public", "pdfjs");
const stamp = join(target, "VERSION");
if (existsSync(stamp) && readFileSync(stamp, "utf8").trim() === pkg.version) process.exit(0);
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const dir of ["cmaps", "standard_fonts"]) cpSync(join(src, dir), join(target, dir), { recursive: true, filter: (f) => !/LICENSE/.test(f) });
// solo i decoder di immagini; niente motore JavaScript dei PDF (quickjs)
cpSync(join(src, "wasm"), join(target, "wasm"), { recursive: true, filter: (f) => !/quickjs|LICENSE/i.test(f) });
writeFileSync(stamp, pkg.version + "\n");
console.log(`Dati di pdf.js ${pkg.version} pronti in public/pdfjs`);
