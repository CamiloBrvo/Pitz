// Vérifie la taille de la version publiée (budgets : PROMPT section 11). Code de sortie 1 si dépassement.
import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
const root = process.argv[2] ?? 'dist'; const MB = 1024 * 1024;
if (!existsSync(root)) { console.error(`Dossier absent : ${root}`); process.exit(1); }
const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
const size = (f: string): number => (/\.(js|css|html|json|wasm)$/.test(f) ? gzipSync(readFileSync(f)).length : statSync(f).size);
/** Demandé avant le menu jouable, relevé au navigateur en qualité moyenne et élevée : cité, public, roi et quatre joueurs compris. Restent à part le terrain du village, les corps `_lod1` de la qualité basse et deux fichiers que le jeu ne demande jamais. */
const later = /models\/env\/village_court|models\/chars\/(crowd\.glb|player_paint\.webp|player_\w_lod1|rival_)|models\/later\//;
let first = 0; let total = 0; for (const f of files) { const s = size(f); total += s; if (!later.test(f)) first += s; }
const show = (n: string, v: number, max: number): boolean => { const ok = v <= max * MB; console.log(`${ok ? 'OK ' : 'TROP'} ${n} : ${(v / MB).toFixed(1)} Mo (max ${max})`); return ok; };
for (const f of files.toSorted((a, b) => size(b) - size(a)).slice(0, 8)) console.log(`  ${(size(f) / MB).toFixed(2)} Mo  ${relative(root, f)}`);
const ok = [show('premier chargement', first, +(process.env.PITZ_FIRST_MB ?? 30)), show('total', total, +(process.env.PITZ_TOTAL_MB ?? 100))].every(Boolean); if (!ok) process.exit(1);
