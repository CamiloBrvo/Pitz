import { DEFAULT_SETTINGS, type ActionName, type Settings } from '../../app/contracts.ts';
import { button, choice, h, slider, toggle } from '../dom.ts';
import { getLang, t } from '../i18n/index.ts';
import { keyLabel } from '../keys.ts';
import type { Ctx } from './context.ts';

const ACTIONS: readonly ActionName[] = ['up', 'down', 'left', 'right', 'strike', 'lob', 'drop', 'dive', 'sprint', 'call', 'pause'];
const percent = (v: number): string => `${Math.round(v * 100)}${getLang() === 'fr' ? '\u00a0' : ''}%`;
let waitingFor: ActionName | null = null;

export function settingsPage(ctx: Ctx): HTMLElement {
  const s = ctx.app.settings;
  const save = (): void => ctx.app.settingsChanged();
  const words = [t('set.off'), t('set.on')] as const;
  /** Interrupteur ou curseur relié à un champ de Settings. */
  const flag = (k: 'dynamicResolution' | 'wideCamera' | 'ballOutline' | 'teamPatterns' | 'subtitles', hint = false): HTMLElement =>
    toggle(t(`set.${k}`), k, s[k], words, (v) => { s[k] = v; save(); }, hint ? t(`set.${k}.note` as 'set.wideCamera.note') : undefined);
  const range = (k: 'cameraShake' | 'gameSpeed' | 'placementAssist' | 'mouseSensitivity', min: number, max: number, step: number): HTMLElement =>
    slider(t(`set.${k}`), k, s[k], min, max, step, percent, (v) => { s[k] = v; save(); });
  const vol = (k: keyof Settings['volume']): HTMLElement =>
    slider(t(`set.volume.${k}`), `vol.${k}`, s.volume[k], 0, 1, 0.05, percent, (v) => { s.volume[k] = v; save(); });

  const keys = h('div', { class: 'pz-keys' });
  for (const a of ACTIONS) {
    keys.append(h('div', { class: 'pz-field' }, h('span', { class: 'pz-label' }, t(`action.${a}`)),
      h('div', { class: 'pz-row' }, h('button', {
        type: 'button', class: 'pz-key', key: `key.${a}`, attrs: { 'aria-label': `${t(`action.${a}`)} : ${s.keys[a].map(keyLabel).join(', ')}` },
        on: { click: () => {
          waitingFor = a; ctx.refresh();
          ctx.capture((code) => { waitingFor = null; if (code && (code !== 'Escape' || a === 'pause')) { bind(s, a, code); save(); } ctx.refresh(); });
        } },
      }, waitingFor === a ? t('set.press') : s.keys[a].map(keyLabel).join('  /  ') || t('set.unbound')))));
  }

  return h('div', { class: 'pz-settings' },
    h('h2', null, t('menu.settings')),
    choice(t('set.language'), 'lang', [{ value: 'fr', label: 'Français' }, { value: 'en', label: 'English' }], s.language, (v) => { s.language = v; save(); ctx.refreshAll(); }),
    h('div', { class: 'cols' }, h('div', null,
    h('section', null, h('h3', null, t('set.sec.reading')),
      choice(t('set.textScale'), 'text', [0.9, 1, 1.2, 1.4].map((v) => ({ value: v, label: percent(v) })), s.textScale, (v) => { s.textScale = v; save(); ctx.refreshAll(); }),
      flag('subtitles', true), flag('teamPatterns', true), flag('ballOutline'),
      choice(t('set.landingMarker'), 'marker', (['full', 'discreet', 'off'] as const).map((v) => ({ value: v, label: t(`set.marker.${v}`) })), s.landingMarker, (v) => { s.landingMarker = v; save(); })),
    h('section', null, h('h3', null, t('set.sec.comfort')),
      choice(t('set.cinematics'), 'cine', (['full', 'short', 'off'] as const).map((v) => ({ value: v, label: t(`set.cinematics.${v}`), note: t(`set.cinematics.${v}.note`) })), s.cinematics, (v) => { s.cinematics = v; save(); }),
      flag('wideCamera', true), range('cameraShake', 0, 1, 0.1), range('gameSpeed', 0.5, 1, 0.05), h('p', { class: 'pz-hint' }, t('set.gameSpeed.note')), range('placementAssist', 0, 1, 0.1)),
    h('section', null, h('h3', null, t('set.sec.image')),
      choice(t('set.quality'), 'quality', (['low', 'medium', 'high'] as const).map((v) => ({ value: v, label: t(`set.quality.${v}`) })), s.quality, (v) => { s.quality = v; save(); }),
      flag('dynamicResolution', true),
      choice(t('set.renderer'), 'renderer', [{ value: 'auto', label: t('set.renderer.auto'), note: t('set.renderer.note') }, { value: 'webgl', label: 'WebGL 2', note: t('set.renderer.note') }], s.renderer, (v) => { s.renderer = v; save(); }))),
    h('div', null,
    h('section', null, h('h3', null, t('set.sec.sound')), vol('master'), vol('effects'), vol('crowd'), vol('music')),
    h('section', null, h('h3', null, t('set.sec.controls')), range('mouseSensitivity', 0.3, 2.5, 0.1), keys, h('p', { class: 'pz-hint' }, t('set.pad')),
      button(t('set.resetKeys'), () => { Object.assign(s.keys, structuredClone(DEFAULT_SETTINGS.keys)); save(); ctx.refresh(); }, { key: 'resetKeys' })),
)),
  );
}

/** Donne la touche à l'action et la retire aux autres. Une action privée de touche récupère l'ancienne. */
function bind(s: Settings, action: ActionName, code: string): void {
  const old = s.keys[action][0];
  for (const a of ACTIONS) {
    if (a === action || !s.keys[a].includes(code)) continue;
    s.keys[a] = s.keys[a].filter((k) => k !== code);
    if (!s.keys[a].length && old) s.keys[a] = [old];
  }
  s.keys[action] = [code, ...s.keys[action].slice(1).filter((k) => k !== code)];
}
