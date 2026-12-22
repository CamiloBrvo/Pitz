import { initPhysics } from '@pitz/game-core';
import { App } from './app/app.ts';
import type { AudioEngine, Controls, Settings, Ui, AppApi } from './app/contracts.ts';
import { devPanel } from './app/dev-panel.ts';
import { loadSettings, saveSettings } from './app/settings.ts';

const style = document.createElement('style');
style.textContent = 'html,body{margin:0;height:100%;background:#1b0f0b;overflow:hidden;overscroll-behavior:none}canvas#view{position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none}#ui{position:fixed;inset:0;pointer-events:none}';
document.head.append(style);

const settings = loadSettings();
const app = new App(settings, () => saveSettings(settings));
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const query = new URLSearchParams(location.search);
type Mod = Record<string, unknown>;
const mods = import.meta.glob<Mod>(['./ui/index.ts', './ui/controls.ts', './audio/index.ts']);
const load = async (p: string): Promise<Mod | null> => (query.has('bare') || !mods[p] ? null : mods[p]());

const [ui, controls, audio] = await Promise.all([load('./ui/index.ts'), load('./ui/controls.ts'), load('./audio/index.ts'), initPhysics()]);
if (ui) app.parts.ui = (ui.createUi as (r: HTMLElement, a: AppApi) => Ui)(document.querySelector<HTMLElement>('#ui')!, app);
if (controls) app.parts.controls = (controls.createControls as (c: HTMLElement, s: Settings) => Controls)(canvas, settings);
if (audio) app.parts.audio = (audio.createAudio as (s: Settings) => AudioEngine)(settings);
app.parts.ui?.showLoading(0.15);
await app.init(canvas, (p) => app.parts.ui?.showLoading(p));
devPanel(app);
if (import.meta.env.DEV) Object.assign(window, { pitz: app });
const cine = query.get('cine'); const demo = cine !== null && !['0', 'full', 'menu', 'opening'].includes(cine);
if (demo) {
  // Revoir une scène : ?cine=entrance, short, point, macaw, matchpoint, victory ou defeat, avec &rival=council, weaver ou returned.
  app.parts.ui?.hideLoading(); await app.demo(cine, query.get('rival'), query.get('amb') === 'noon' ? 'noon' : 'dawn', query.get('venue') === 'village' ? 'village' : 'copan', query.get('mode') === 'duel');
} else if (query.has('auto') || (!app.parts.ui && (cine === null || cine === '0' || cine === 'full'))) {
  app.parts.ui?.hideLoading();
  await app.start({ kind: 'local', mode: (query.get('mode') as 'normal' | null) ?? 'normal', venue: 'copan', ambience: query.get('amb') === 'noon' ? 'noon' : 'dawn', mateLevel: 'noble', foeLevel: 'noble', names: ['Toi', 'Coéquipier', 'Adversaire 1', 'Adversaire 2'] });
} else { app.parts.ui?.hideLoading(); app.parts.ui?.showMenu(); app.welcome(); }
