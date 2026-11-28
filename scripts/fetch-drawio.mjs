/**
 * Scarica l'editor draw.io (Apache 2.0) e lo prepara per l'uso offline dentro l'app.
 * Versione e hash SHA-256 sono fissati: un file diverso da quello atteso viene rifiutato.
 * Uso: node scripts/fetch-drawio.mjs  (eseguito in automatico prima di dev e build)
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import AdmZip from "adm-zip";

const VERSION = "32.7.7";
const SHA256 = "e84ac13ee1e6c2bded36b6e920a2e8abfa37df277a6d9697ae8dc28f7bbeb9f1";
const URL = `https://github.com/jgraph/drawio/releases/download/v${VERSION}/draw.war`;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "public", "drawio");
const stamp = join(target, "VERSION");
const cache = join(root, "node_modules", ".cache", `drawio-${VERSION}.war`);

if (existsSync(stamp) && readFileSync(stamp, "utf8").trim() === VERSION) {
  console.log(`draw.io ${VERSION} già presente`);
  process.exit(0);
}

let buf;
if (existsSync(cache)) buf = readFileSync(cache);
else {
  console.log(`Scarico draw.io ${VERSION}…`);
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`Download non riuscito: HTTP ${res.status}`);
  buf = Buffer.from(await res.arrayBuffer());
}
const hash = createHash("sha256").update(buf).digest("hex");
if (hash !== SHA256) throw new Error(`Hash SHA-256 inatteso per draw.war: ${hash}`);
mkdirSync(dirname(cache), { recursive: true });
writeFileSync(cache, buf);

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
new AdmZip(buf).extractAllTo(target, true);

// Rimuove ciò che non serve offline (server, integrazioni cloud, sorgenti di sviluppo, altre lingue)
const remove = [
  "WEB-INF", "META-INF", "connect", "js/diagramly", "js/grapheditor", "js/integrate.min.js", "js/viewer.min.js",
  "js/viewer-static.min.js", "js/onedrive", "js/simplepeer", "js/embed.dev.js", "teams.html", "onedrive3.html",
  "service-worker.js", "monday-app-association.json",
];
for (const r of remove) rmSync(join(target, r), { recursive: true, force: true });
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".map") || /^workbox-.*\.js$/.test(e.name)) rmSync(p);
  }
};
walk(target);
for (const f of readdirSync(join(target, "resources"))) {
  if (f.startsWith("dia_") && f !== "dia_it.txt") rmSync(join(target, "resources", f));
}
writeFileSync(stamp, VERSION + "\n");
console.log(`draw.io ${VERSION} pronto in public/drawio`);
