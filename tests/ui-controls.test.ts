import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NO_INPUT, type PlayerInput } from '@pitz/game-core';
import { DEFAULT_SETTINGS, type Controls } from '../packages/client/src/app/contracts.ts';
import en from '../packages/client/src/ui/i18n/en.json' with { type: 'json' };
import fr from '../packages/client/src/ui/i18n/fr.json' with { type: 'json' };

const UI = new URL('../packages/client/src/', import.meta.url).pathname.replaceAll('%20', ' ').replaceAll('%2C', ',');

describe('textes', () => {
  it('fr et en ont les mêmes clés et les mêmes variables', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(fr) as (keyof typeof fr)[]) { expect(fr[k], k).not.toBe(''); expect(vars(en[k]), k).toEqual(vars(fr[k])); }
  });
  it('aucun nom interdit, une seule phrase par consigne du didacticiel', () => {
    expect(JSON.stringify([fr, en])).not.toMatch(/pok.?ta.?pok/i);
    for (const t of [fr, en]) for (const [k, v] of Object.entries(t)) if (k.startsWith('tuto.')) expect(v.match(/[.!?](\s|$)/g)?.length, k).toBe(1);
  });
  it('les fautes annoncées sont celles que le jeu siffle : pied et tête (D-26)', () => {
    for (const [t, no] of [[fr, /main|bras/i], [en, /hand|arm/i]] as const) for (const k of ['reason.bodyFault', 'tip.hip'] as const) expect(t[k], k).not.toMatch(no);
  });
  it('aucun texte français en dur dans les écrans', () => {
    for (const f of [...readdirSync(`${UI}ui/screens`).map((x) => `ui/screens/${x}`), 'ui/index.ts', 'ui/hud.ts']) {
      const code = readFileSync(UI + f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace("'Français'", '');
      expect(code.match(/'[^'\n]*[éèêàçùÉ’][^'\n]*'/g), f).toBeNull();
    }
  });
});

describe('commandes', () => {
  let c: Controls; let win: EventTarget; let canvas: EventTarget; const pads: unknown[] = [];
  const fire = (t: EventTarget, type: string, props: object): void => { t.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)); };
  const read = (): PlayerInput => { const o = { ...NO_INPUT }; c.read(o); return o; };
  beforeAll(async () => {
    win = Object.assign(new EventTarget(), { innerWidth: 1000 }); canvas = new EventTarget();
    const el = () => Object.assign(new EventTarget(), { style: {}, classList: { add() {}, remove() {}, toggle() {} }, append() {}, hidden: false });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { pointerLockElement: null, createElement: el, body: el(), hidden: false }));
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('navigator', { userAgent: 'test', getGamepads: () => pads });
    const { createControls } = await import('../packages/client/src/ui/controls.ts');
    c = createControls(canvas as HTMLElement, structuredClone(DEFAULT_SETTINGS)); c.enabled = true;
  });
  it('un clic plus court qu’un pas donne exactement un pas de frappe', () => {
    fire(canvas, 'mousedown', { button: 0 }); fire(win, 'mouseup', { button: 0 });
    expect([read().strike, read().strike]).toEqual([true, false]);
    fire(canvas, 'mousedown', { button: 0 }); expect([read().strike, read().strike]).toEqual([true, true]);
    fire(win, 'mouseup', { button: 0 }); expect(read().strike).toBe(false);
  });
  it('avancer suit le cap : nord puis est', () => {
    c.reset(0); fire(win, 'keydown', { code: 'KeyW' });
    let o = read(); expect(o.moveX).toBeCloseTo(0); expect(o.moveZ).toBeCloseTo(-1);
    c.reset(Math.PI / 2); o = read(); expect(o.moveX).toBeCloseTo(1); expect(o.moveZ).toBeCloseTo(0);
    fire(win, 'keyup', { code: 'KeyW' }); fire(win, 'keydown', { code: 'KeyD' });
    c.reset(0); o = read(); expect(o.moveX).toBeCloseTo(1); expect(o.moveZ).toBeCloseTo(0);
    fire(win, 'keyup', { code: 'KeyD' });
  });
  it('le cap reste à 100° au plus du dernier réglage', () => {
    c.reset(Math.PI); fire(win, 'mousemove', { clientX: 500, movementX: 99999 }); expect(c.yaw).toBeCloseTo(Math.PI + (100 * Math.PI) / 180);
    fire(win, 'mousemove', { clientX: 500, movementX: -99999 }); expect(c.yaw).toBeCloseTo(Math.PI - (100 * Math.PI) / 180);
  });
  it('au service la vue revient en douceur, et le joueur peut la reprendre', () => {
    c.reset(0); fire(win, 'mousemove', { clientX: 500, movementX: 300 }); const turned = c.yaw; expect(turned).toBeGreaterThan(0.1);
    c.recentre(0); expect(c.yaw).toBe(turned); c.poll(1 / 60); expect(c.yaw).toBeLessThan(turned); expect(c.yaw).toBeGreaterThan(turned * 0.7);
    fire(win, 'mousemove', { clientX: 500, movementX: 50 }); const mine = c.yaw; c.poll(1 / 60); expect(c.yaw).toBe(mine);
    c.recentre(0); for (let i = 0; i < 120; i++) c.poll(1 / 60); expect(c.yaw).toBe(0);
  });
  it('manette : mouvement, frappe, bascule du sprint, pause', () => {
    c.reset(0);
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    pads.push({ connected: true, axes: [0, -1, 0, 0], buttons });
    let paused = 0; c.onPause = () => { paused++; };
    buttons[7].value = 1; buttons[10].pressed = true; c.poll(0.016);
    const o = read(); expect(c.device).toBe('gamepad'); expect(o.moveZ).toBeCloseTo(-1); expect(o.strike).toBe(true); expect(o.sprint).toBe(true);
    buttons[7].value = 0; buttons[9].pressed = true; c.poll(0.016); c.poll(0.016); expect(read().strike).toBe(false); expect(paused).toBe(1);
    pads.length = 0; c.poll(0.016); expect(read().moveZ).toBeCloseTo(0);
  });
  it('une touche déjà prise par le menu ne rouvre pas la pause', async () => {
    await new Promise((ok) => { setTimeout(ok, 320); }); let n = 0; c.onPause = () => { n++; };
    const taken = Object.assign(new Event('keydown', { cancelable: true }), { code: 'Escape' }); taken.preventDefault(); win.dispatchEvent(taken); expect(n).toBe(0);
    fire(win, 'keydown', { code: 'Escape' }); fire(win, 'keyup', { code: 'Escape' }); expect(n).toBe(1); c.onPause = null;
  });
  it('en pause, aucun appui ne passe la scène ; un bouton tenu ne compte pas à la reprise', async () => {
    const { Skipper } = await import('../packages/client/src/cine/skip.ts'); let paused = true; let n = 0; const win = new EventTarget();
    vi.stubGlobal('addEventListener', win.addEventListener.bind(win)); const s = new Skipper(() => { n++; }, () => paused); s.mode = 'all';
    const pad = { connected: true, axes: [0, 0, 0, 0], buttons: [{ pressed: true, value: 1 }] }; pads.push(pad);
    const e = Object.assign(new Event('mousedown', { cancelable: true }), { button: 0 }); win.dispatchEvent(e); fire(win, 'keydown', { code: 'ArrowDown' }); s.poll(); expect([n, e.defaultPrevented]).toEqual([0, false]);
    paused = false; s.poll(); expect(n).toBe(0); pad.buttons[0].pressed = false; s.poll(); pad.buttons[0].pressed = true; s.poll(); expect(n).toBe(1);
    fire(win, 'keydown', { code: 'Space' }); expect(n).toBe(2); s.mode = 'off'; pads.length = 0;
  });
  it('manette : un bouton tenu à l’activation ne compte qu’après son relâchement', () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })); pads.push({ connected: true, axes: [0, 0, 0, 0], buttons });
    c.enabled = false; buttons[7].value = 1; buttons[7].pressed = true; c.poll(0.016); c.enabled = true;
    c.poll(0.016); expect(read().strike).toBe(false);
    buttons[7].value = 0; buttons[7].pressed = false; c.poll(0.016); buttons[7].value = 1; c.poll(0.016); expect(read().strike).toBe(true);
    pads.length = 0; c.poll(0.016);
  });
});
