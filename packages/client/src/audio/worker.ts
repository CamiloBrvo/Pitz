/** Calcule les sons hors du fil principal : le jeu ne perd aucune image. */
import { RECIPES, type SoundName } from './sounds.ts';

for (const name of Object.keys(RECIPES) as SoundName[]) { const data = RECIPES[name].make(); postMessage({ name, data }, { transfer: [data.buffer] }); }
postMessage(null); close();
