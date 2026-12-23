import { afterEach, expect, it, vi } from 'vitest';
import { loadSettings } from '../packages/client/src/app/settings.ts';

afterEach(() => vi.unstubAllGlobals());
it('une nouvelle action ne prend pas une touche déjà choisie par le joueur', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false })); vi.stubGlobal('navigator', { language: 'fr' });
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ keys: { dive: ['Mouse2'], call: ['KeyF'] } }) });
  const k = loadSettings().keys; expect(k.dive).toEqual(['Mouse2']); expect(k.lob).toEqual(['KeyR']); expect(k.drop).toEqual(['KeyC']);
  const all = Object.values(k).flat(); expect(new Set(all).size).toBe(all.length);
});
