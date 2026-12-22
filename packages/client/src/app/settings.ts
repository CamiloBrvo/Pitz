import { DEFAULT_SETTINGS, type Settings } from './contracts.ts';
const KEY = 'pitz.settings.v1';

export function loadSettings(): Settings {
  const s = structuredClone(DEFAULT_SETTINGS);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { s.cameraShake = 0; s.cinematics = 'short'; }
  if (!navigator.language.startsWith('fr')) s.language = 'en';
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    Object.assign(s, o, { volume: { ...s.volume, ...o.volume }, keys: { ...s.keys, ...o.keys } });
  } catch { /* stockage indisponible : réglages par défaut */ }
  return s;
}
export function saveSettings(s: Settings): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* rien */ } }
