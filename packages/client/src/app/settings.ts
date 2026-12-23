import { DEFAULT_SETTINGS, type ActionName, type Settings } from './contracts.ts';
const KEY = 'pitz.settings.v1';

export function loadSettings(): Settings {
  const s = structuredClone(DEFAULT_SETTINGS);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { s.cameraShake = 0; s.cinematics = 'short'; }
  if (!navigator.language.startsWith('fr')) s.language = 'en';
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    // Une action ajoutée depuis ne prend pas une touche que le joueur a déjà donnée à une autre.
    const own: Partial<Settings['keys']> = o.keys ?? {}; const used = new Set(Object.values(own).flat());
    for (const a of Object.keys(s.keys) as ActionName[]) if (!own[a]) s.keys[a] = s.keys[a].filter((c) => !used.has(c));
    Object.assign(s, o, { volume: { ...s.volume, ...o.volume }, keys: { ...s.keys, ...o.keys } });
  } catch { /* stockage indisponible : réglages par défaut */ }
  return s;
}
export function saveSettings(s: Settings): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* rien */ } }
