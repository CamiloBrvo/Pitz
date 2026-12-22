/**
 * Illustrations originales, dessinées ici en SVG : portraits, lieux, biens et titre.
 * Trait de fumée et aplats minéraux, comme un codex peint. Aucun glyphe, aucune copie d'une œuvre.
 */
import type { BotLevel } from '@pitz/game-core';
import type { Ambience, RivalId, Venue } from '../app/contracts.ts';
import type { Good } from '../solo/career.ts';

const INK = '#1d1410'; const RED = '#9b2a1f'; const DEEP = '#641611'; const CREAM = '#efe2c0'; const JADE = '#2f7d62'; const QUETZAL = '#1f6d5e';
const BLUE = '#3f8fa3'; const OCHRE = '#c98a2b'; const SKIN = '#a4603a'; const SKIN2 = '#8a4c2d'; const HAIR = '#231712'; const BARK = '#7a5733';

/** Rugosité commune du trait. Un seul exemplaire dans la page, partagé par toutes les images. */
const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<filter id="pz-hand" x="-3%" y="-3%" width="106%" height="106%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".022" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5" result="d"/>
<feTurbulence type="fractalNoise" baseFrequency=".016 .03" numOctaves="4" seed="9" result="g"/><feColorMatrix in="g" values="0 0 0 0 .16 0 0 0 0 .07 0 0 0 0 .03 0 0 .95 0 -.38" result="dark"/><feColorMatrix in="g" values="0 0 0 0 1 0 0 0 0 .95 0 0 0 0 .8 1 0 0 0 -.42" result="light"/>
<feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="2" result="f"/><feColorMatrix in="f" values="0 0 0 0 .95 0 0 0 0 .89 0 0 0 0 .74 0 0 0 2.2 -1.42" result="chip"/>
<feComposite in="dark" in2="d" operator="in" result="d1"/><feComposite in="light" in2="d" operator="in" result="d2"/><feComposite in="chip" in2="d" operator="in" result="d3"/><feMerge><feMergeNode in="d"/><feMergeNode in="d1"/><feMergeNode in="d2"/><feMergeNode in="d3"/></feMerge></filter>
<filter id="pz-brush" x="-4%" y="-40%" width="108%" height="180%"><feTurbulence type="fractalNoise" baseFrequency=".012 .22" numOctaves="3" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="16"/></filter>
<filter id="pz-stone" x="-6%" y="-10%" width="112%" height="125%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".016" numOctaves="2" seed="12" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="7" result="d"/>
<feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="4" seed="3" result="g"/>
<feGaussianBlur in="d" stdDeviation="6" result="b"/><feColorMatrix in="b" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .1 .1 .1 .75 0" result="h1"/><feColorMatrix in="g" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .5 0" result="h2"/><feComposite in="h1" in2="h2" operator="arithmetic" k2="1" k3="1.1" result="h"/>
<feDiffuseLighting in="h" surfaceScale="9" diffuseConstant="1.12" lighting-color="#fff6e6" result="l"><feDistantLight azimuth="236" elevation="52"/></feDiffuseLighting>
<feComposite in="l" in2="d" operator="arithmetic" k1="1.12" k3=".06" result="c"/><feComposite in="c" in2="d" operator="in" result="face"/>
<feDropShadow in="d" dx="5" dy="9" stdDeviation="7" flood-color="#04110f" flood-opacity=".75" result="sh"/><feMerge><feMergeNode in="sh"/><feMergeNode in="face"/></feMerge></filter>
</defs></svg>`;
export function installArt(root: HTMLElement): void {
  const box = document.createElement('div'); box.className = 'pz-defs'; box.innerHTML = DEFS; root.append(box);
  root.style.setProperty('--swash', swash(77)); root.style.setProperty('--swash-2', swash(4051));
}

function make(view: string, body: string, cls = '', label = ''): SVGElement {
  const box = document.createElement('div');
  box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" class="pz-art ${cls}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${body}</svg>`;
  return box.firstElementChild as SVGElement;
}
const p = (d: string, fill = 'none', w = 3, stroke = INK, more = ''): string => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${more}/>`;
const o = (x: number, y: number, r: number, fill: string, w = 3, ry = r): string => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${fill}" stroke="${INK}" stroke-width="${w}"/>`;
const hand = (s: string): string => `<g filter="url(#pz-hand)">${s}</g>`;

// --- Titre ------------------------------------------------------------------------

const P = 'M6 8C40 17 88 10 122 10C188 10 220 44 220 97C220 151 182 184 124 184C113 184 105 183 98 182C97 216 100 252 112 291C80 284 38 284 4 291C19 230 20 80 6 8Z';
const HOLE = 'M88 46C100 41 114 40 128 40C160 40 176 64 176 97C176 130 159 153 126 153C112 153 100 152 88 148Z';
const REST = 'M250 8C285 17 319 17 354 8C341 80 341 216 354 291C320 284 284 284 250 291C263 216 263 80 250 8ZM384 10C460 19 550 19 627 10C621 32 621 58 628 82C602 69 576 65 549 66C545 132 548 220 561 291C526 284 486 284 451 291C464 220 467 132 463 66C436 65 410 69 383 82C390 58 390 32 384 10ZM660 10C731 19 806 18 879 8C874 42 852 78 823 120L753 223C797 228 846 223 887 204C879 234 879 262 887 291C806 282 731 283 652 292C656 262 673 231 701 189L777 75C736 70 696 74 659 92C666 64 666 36 660 10Z';
/** Titre sculpté dans le stuc : bords évasés, sillon rouge, et la balle de caoutchouc dans la boucle du P. */
let titles = 0;
export function title(): SVGElement {
  const n = ++titles;
  const d = `${P}${HOLE}${REST}`;
  return make('-20 -14 934 334', `<defs><clipPath id="pz-tl${n}"><path clip-rule="evenodd" d="${d}"/></clipPath><linearGradient id="pz-tg${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6eedc"/><stop offset=".55" stop-color="#e9dcc2"/><stop offset=".84" stop-color="#d3a78e"/><stop offset="1" stop-color="#a8503f"/></linearGradient></defs>
<g filter="url(#pz-stone)"><path fill-rule="evenodd" fill="url(#pz-tg${n})" stroke="url(#pz-tg${n})" stroke-width="17" stroke-linejoin="round" d="${d}"/><path clip-path="url(#pz-tl${n})" d="${d}" fill="none" stroke="#86200f" stroke-width="9" stroke-linejoin="round"/><circle cx="131" cy="97" r="25" fill="#3a2a24"/><path d="M116 88C121 79 131 76 141 80" fill="none" stroke="#8a6a58" stroke-width="5" stroke-linecap="round"/></g>`, 'pz-title', 'Pitz');
}

// --- Portraits --------------------------------------------------------------------

const FACE = 'M96 50C116 58 129 76 138 96C146 108 156 116 161 127C162 134 154 136 148 136C152 140 155 143 153 147C151 150 148 150 147 151C151 153 152 157 149 160C146 163 145 164 146 169C147 178 137 185 124 184C117 183 114 182 112 182C111 192 112 200 116 210L70 212C74 196 74 182 70 168C60 150 56 122 62 96C67 72 80 54 96 50Z';
const FACE_W = 'M96 50C116 58 128 76 135 97C142 109 151 117 155 127C156 133 150 135 145 135C149 139 153 142 152 146C150 149 147 150 145 150C149 152 151 156 147 159C143 162 142 164 143 168C143 176 134 182 122 181C115 180 112 178 110 178C109 190 110 200 113 210L74 212C77 196 76 182 72 168C62 150 57 122 63 96C68 72 80 54 96 50Z';
const FACE_O = 'M94 52C116 58 130 76 137 97C147 101 158 114 164 129C164 137 155 138 149 137C153 141 155 144 153 148C151 151 148 151 147 152C151 154 153 158 149 162C146 165 147 168 149 173C150 184 138 191 122 189C114 188 111 186 110 186C110 194 113 202 118 210L66 212C71 196 71 182 67 168C58 150 55 122 61 96C66 72 78 54 94 52Z';
const BACK = 'M8 250C12 216 36 199 70 189C86 206 104 206 116 192C150 199 176 214 182 250Z';
/** Ombre posée au lavis sous la mâchoire et derrière la joue. */
const WASH = '<path d="M74 168C84 178 100 184 112 182C112 192 112 200 116 208L72 210C75 194 76 182 74 168ZM66 120C70 150 84 172 112 180C92 184 78 172 70 160C64 148 62 132 66 120Z" fill="#3a1710" opacity=".3"/>';
/** Traits du visage : œil en amande, aile du nez, bouche, oreille percée. */
const features = (skin2: string, age = false): string => `${WASH}${p('M116 104C122 97 132 97 138 104C131 109 122 109 116 104Z', CREAM, 2.2)}<ellipse cx="131" cy="103" rx="4" ry="4.4" fill="${INK}"/>${p('M112 94C120 88 129 88 136 92', 'none', 3.4)}${p('M147 122C143 124 142 130 146 134', 'none', 2.2)}${p('M150 146C145 148 139 148 135 145', 'none', 2.6)}${p('M82 112C74 108 72 124 80 134C86 138 90 132 88 124', skin2, 2.6)}${age ? p('M137 138C133 142 131 148 132 154M112 110C108 112 106 115 105 118M120 80C124 80 128 82 131 85', 'none', 1.8) : ''}`;
const spool = (fill: string, r = 11): string => `${o(82, 140, r, fill)}${o(82, 140, r * 0.36, CREAM, 2)}`;
const feather = (x: number, y: number, a: number, l: number, fill: string): string => `<g transform="translate(${x} ${y}) rotate(${a})">${p(`M0 0C${-l * 0.13} ${-l * 0.3} ${-l * 0.13} ${-l * 0.78} ${l * 0.04} ${-l}C${l * 0.16} ${-l * 0.74} ${l * 0.13} ${-l * 0.3} 0 0Z`, fill, 2.4)}${p(`M0 ${-l * 0.08}L${l * 0.02} ${-l * 0.84}`, 'none', 1.4)}</g>`;
const fan = (x: number, y: number, from: number, to: number, n: number, l: number, fills: readonly string[]): string => Array.from({ length: n }, (_, i) => feather(x, y, from + ((to - from) * i) / Math.max(1, n - 1), l * (0.86 + 0.14 * Math.sin((i / Math.max(1, n - 1)) * Math.PI)), fills[i % fills.length])).join('');
const beads = (pts: readonly (readonly [number, number])[], fill: string, r = 6): string => pts.map(([x, y]) => o(x, y, r, fill, 2.2)).join('');
const NECK = [[66, 199], [76, 206], [88, 210], [101, 209], [112, 202]] as const;
const steps = (y: number): string => p(`M30 ${y}h12v-9h12v-9h12v9h12v9h12v-9h12v-9h12v9h12v9h12v-9h12v-9h8`, 'none', 3, RED);

const WHO: Record<BotLevel | RivalId, { bg: string; body: string }> = {
  villager: { bg: '#cfb67c', body: `${p(BACK, CREAM)}${p('M44 214C70 232 120 232 146 214', 'none', 2)}${p(FACE, SKIN)}${p('M94 52C70 60 58 88 60 118C62 128 70 126 74 116C84 92 108 80 128 78C118 60 106 50 94 52Z', HAIR)}${features(SKIN2)}${spool(BARK, 7)}
${p('M12 88C48 66 128 50 184 62C186 70 180 74 172 74C120 74 60 90 20 104C10 104 8 94 12 88Z', '#d8ae5e')}${p('M58 74C60 40 76 24 100 22C122 22 134 40 138 58C112 58 84 64 58 74Z', '#d8ae5e')}${p('M58 68C84 58 112 52 136 52M66 46C86 38 110 34 128 38M80 28L78 66M102 23L104 58M122 32L126 54M40 86L46 92M70 77L74 84M130 63L132 71M156 62L156 70', 'none', 1.8)}` },
  warrior: { bg: '#b8804f', body: `${p(BACK, SKIN2)}${p('M50 214C60 232 58 244 56 250M136 212C132 230 134 244 136 250', 'none', 6, DEEP)}${p(FACE, SKIN)}${p('M112 92C126 86 140 90 144 100L150 112C136 116 118 114 108 110Z', '#2b1c17', 2)}${p('M96 50C74 54 60 80 60 116C64 128 72 122 76 112C84 90 104 74 124 72C116 58 106 50 96 50Z', HAIR)}${p('M66 66C60 42 66 18 88 12C106 12 104 34 92 50C82 54 74 60 66 66Z', HAIR)}${p('M64 60C74 50 88 44 98 46L96 56C84 56 74 62 68 70Z', RED)}${p('M60 98C76 78 104 68 128 76L133 86C108 80 82 88 62 110Z', RED)}${features(SKIN2)}${spool(CREAM, 9)}${beads(NECK, CREAM, 5.5)}` },
  noble: { bg: '#8fa79a', body: `${fan(74, 62, -72, 4, 7, 74, [QUETZAL, JADE])}${p(BACK, '#f4ead0')}${p('M28 236C60 250 130 250 164 236', 'none', 2.4, RED)}${[[52, 226], [92, 236], [134, 226]].map(([x, y]) => p(`M${x - 9} ${y}C${x - 9} ${y - 13} ${x + 9} ${y - 13} ${x + 9} ${y}C${x + 4} ${y + 8} ${x - 4} ${y + 8} ${x - 9} ${y}ZM${x} ${y - 9}V${y + 4}`, RED, 2)).join('')}${p(FACE, SKIN)}${p('M94 50C70 56 58 88 60 118C64 128 72 124 76 112C86 90 106 76 126 74C118 58 106 48 94 50Z', HAIR)}${p('M58 92C76 68 104 58 126 66L133 82C108 74 80 84 62 108Z', CREAM)}${beads([[74, 86], [90, 76], [107, 71]], JADE, 6)}${o(124, 73, 9, JADE)}${features(SKIN2)}${spool(JADE, 13)}${beads(NECK, JADE, 7)}` },
  champion: { bg: '#a9452f', body: `${fan(78, 58, -88, 22, 10, 84, [QUETZAL, OCHRE, RED])}${p(BACK, OCHRE)}${[[44, 230], [64, 236], [80, 243], [104, 243], [126, 236], [148, 232], [56, 220], [138, 220]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="4" fill="none" stroke="${INK}" stroke-width="3"/>`).join('')}${p(FACE_O, SKIN)}${p('M140 120C130 124 120 134 118 150C126 160 138 162 148 160L147 151L153 147L148 136L160 130Z', RED, 1.6)}${p('M94 50C72 56 58 88 60 118C64 128 72 124 76 112C86 90 106 76 126 74C118 58 106 48 94 50Z', HAIR)}${p('M56 96C74 64 108 50 134 66L142 84C112 70 80 82 60 114Z', DEEP)}${p('M66 90C82 70 108 60 132 72', 'none', 3, OCHRE)}${p('M124 66C134 50 154 46 166 54C162 62 154 66 146 66C154 70 156 76 152 82C142 84 132 78 124 66Z', JADE)}${o(144, 60, 3, CREAM, 2)}${features(SKIN2)}${spool(BLUE, 14)}${beads(NECK, JADE, 7.5)}${p('M80 213L88 242L98 213', JADE, 2.4)}` },
  council: { bg: '#c9a45c', body: `${fan(84, 40, -58, 38, 6, 62, [CREAM, QUETZAL])}${p(BACK, '#f4ead0')}${p('M36 222C48 236 60 244 66 250M150 220C140 236 132 244 126 250', 'none', 5, RED)}${p(FACE, SKIN)}${p('M66 118C64 126 70 128 74 118L80 100L66 96Z', HAIR)}${p('M56 98C50 62 72 34 104 32C130 34 140 56 138 82C112 74 82 82 56 98Z', CREAM)}${p('M58 88C80 68 112 60 137 68M58 74C78 54 106 46 130 52M68 54C84 40 104 36 120 40', 'none', 2.2)}${p('M56 98C82 80 112 74 138 82L141 92C112 84 84 90 60 108Z', RED)}${o(122, 66, 11, JADE)}${o(122, 66, 4, CREAM, 2)}${features(SKIN2)}${p('M112 118L132 124M110 126L130 132', 'none', 3, DEEP)}${spool(JADE, 13)}${beads(NECK, JADE, 7)}${beads([[72, 216], [88, 223], [104, 220]], CREAM, 5)}` },
  weaver: { bg: '#7f9fa0', body: `${p('M66 96C44 116 40 168 48 220C58 230 74 224 78 206C72 176 74 140 84 116Z', HAIR)}${p('M48 142L78 136M46 164L76 160M46 186L76 184M48 206L78 204', 'none', 6, RED)}${p(BACK, CREAM)}${steps(246)}${p('M44 206C74 228 112 226 136 202', 'none', 5, BLUE)}${p(FACE_W, '#ab6840')}${p('M124 118C132 118 140 122 144 128C138 136 126 136 118 130Z', RED, 0, 'none', 'opacity=".8"')}${p('M98 48C70 50 54 80 58 122C64 132 74 128 78 114C84 92 96 74 122 70C116 56 108 48 98 48Z', HAIR)}${p('M60 78C52 58 62 34 84 32C98 34 100 48 90 56C104 40 126 40 130 54C130 66 116 70 104 66C88 64 72 68 60 78Z', RED)}${p('M66 66C74 54 82 48 90 56M110 54C118 52 124 54 126 58', 'none', 2)}${features('#8f5431')}${spool(OCHRE, 11)}${beads([[63, 201], [73, 211], [88, 217], [103, 215], [115, 204]], RED, 6)}${o(88, 230, 8, JADE)}` },
  returned: { bg: '#8d7a63', body: `${p(BACK, '#4a2f25')}${p('M40 226L74 236M42 238L70 246M150 224L124 234', 'none', 3, '#7d5741')}${p(FACE_O, '#8a4f33')}${p('M96 50C74 52 58 78 58 106C60 124 56 136 48 148C62 148 72 140 76 122C82 98 102 80 126 76C120 60 108 48 96 50Z', HAIR)}${p('M70 70C64 50 74 36 86 30C84 40 92 44 100 34C102 44 108 46 114 40C112 52 116 58 122 66Z', HAIR)}${features('#6e3d27', true)}${p('M118 84L128 118M116 92L124 90M119 101L127 99M122 111L129 108', 'none', 2.6, '#d59a78')}${p('M78 132C72 150 80 160 74 180C82 184 86 178 86 168C92 156 84 146 86 134Z', CREAM)}${p('M76 146L87 144M77 160L87 158M75 172L85 172', 'none', 2, RED)}${p('M60 199C80 214 104 212 118 197', 'none', 7, BARK)}${p('M66 205L70 198M80 211L83 204M96 211L97 204M109 206L107 199', 'none', 2)}` },
};
export const portrait = (who: BotLevel | RivalId): SVGElement => make('0 0 190 250', hand(`<path d="M8 6H182V244H8Z" fill="${WHO[who].bg}"/><path d="M8 190C60 178 130 200 182 184V244H8Z" fill="${INK}" opacity=".12"/>${WHO[who].body}`), 'portrait');

// --- Lieux -------------------------------------------------------------------------

const SKY: Record<Ambience, readonly [string, string, string]> = { dawn: ['#6f9ba0', '#e9b46a', '#f7e3a8'], noon: ['#3f8fa3', '#a9d0c4', '#fff6d4'] };
let grad = 0;
function sky(a: Ambience): string {
  const id = `pz-s${++grad}`; const [top, low, sun] = SKY[a];
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient></defs><path d="M0 0H320V180H0Z" fill="url(#${id})"/>${o(a === 'dawn' ? 206 : 160, a === 'dawn' ? 62 : 24, a === 'dawn' ? 19 : 15, sun, 0)}${p(a === 'dawn' ? 'M20 34C60 28 84 36 120 30M214 26C244 20 276 28 306 22' : 'M24 26C50 18 74 28 104 22M226 40C254 34 280 40 304 34', 'none', 5, '#fff3d0', 'opacity=".5"')}`;
}
const tree = (x: number, y: number, s: number, f = QUETZAL): string => `<g transform="translate(${x} ${y}) scale(${s})">${p('M-3 0C-1 -16 -2 -26 0 -40', 'none', 5, '#4d3424')}${p('M-26 -36C-30 -52 -14 -60 -8 -58C-4 -70 14 -70 16 -58C30 -58 32 -40 22 -36C10 -30 -16 -30 -26 -36Z', f, 2.4)}${p('M-16 -44C-10 -50 -4 -48 0 -44M6 -52C12 -54 18 -50 18 -46', 'none', 1.8)}</g>`;
const head = (x: number, y: number, flip: number): string => `<g transform="translate(${x} ${y}) scale(${flip} 1)">${p('M-9 8C-13 -6 -5 -15 4 -13C10 -12 12 -7 11 -2C10 4 7 7 5 8Z', CREAM, 2)}${p('M9 -9C18 -9 20 2 14 10C14 4 11 1 7 1Z', OCHRE, 2)}${p('M-10 -4C-14 -10 -10 -16 -5 -16M-11 3C-16 0 -17 -6 -14 -9', 'none', 2.4, RED)}<circle cx="4" cy="-6" r="2.4" fill="${INK}"/></g>`;
const crowdRow = (x0: number, y0: number, x1: number, y1: number, n: number, s: number): string => Array.from({ length: n }, (_, i) => { const k = i / (n - 1); const x = x0 + (x1 - x0) * k; const y = y0 + (y1 - y0) * k + Math.sin(i * 7) * 1.2; return `<path d="M${x - 3 * s} ${y + 8 * s}V${y}h${6 * s}v${8 * s}Z" fill="${[CREAM, RED, BLUE, OCHRE][i % 4]}"/><circle cx="${x}" cy="${y - 1.6 * s}" r="${2.5 * s}" fill="#5e3422"/>`; }).join('');
const hut = (x: number, y: number, s: number): string => `<g transform="translate(${x} ${y}) scale(${s})">${p('M-22 0V-18H22V0Z', '#d9bd86', 2.4)}${p('M-5 0V-13H6V0Z', '#4a2f22', 2)}${p('M-31 -15C-20 -34 -8 -46 0 -52C8 -46 20 -34 31 -15C12 -20 -12 -20 -31 -15Z', '#b0843f', 2.6)}${p('M-14 -20L-3 -46M0 -20V-46M14 -20L4 -46', 'none', 1.6)}</g>`;
export function place(venue: Venue, ambience: Ambience): SVGElement {
  const court = `${p('M0 92C40 60 76 74 112 58C150 40 190 66 226 56C262 48 290 70 320 64V120H0Z', '#54786a', 2)}${p('M0 104C60 84 120 94 170 84C230 76 280 92 320 86V124H0Z', '#3e6a58', 2)}
${p('M124 100V88H134V78H144V69H176V78H186V88H196V100Z', RED, 2.4)}${p('M148 69V56H172V69Z', CREAM, 2.2)}${p('M144 56H176L170 44H150Z', DEEP, 2.2)}${p('M154 100V69H166V100', CREAM, 2)}${p('M154 76h12M154 83h12M154 90h12', 'none', 1.5)}
${p('M0 38L112 92V108H0Z', CREAM)}${p('M320 38L208 92V108H320Z', CREAM)}${p('M0 50L112 95M320 50L208 95', 'none', 5, RED)}${crowdRow(8, 32, 100, 78, 15, 1)}${crowdRow(312, 32, 220, 78, 15, 1)}
${p('M0 84L112 100L132 116L0 172Z', RED)}${p('M320 84L208 100L188 116L320 172Z', '#7f1f18')}${p('M0 90L112 102M320 90L208 102', 'none', 4, OCHRE)}${p('M66 94L62 146M254 94L258 146', 'none', 5, CREAM)}
${p('M132 116H188L320 172V180H0V172Z', '#e3cfa0')}${p('M147 126H173', 'none', 2.4, RED)}${p('M104 128H216', 'none', 2, RED)}${[[24, 80, 1.25], [66, 88, 1], [103, 96, 0.8]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})">${head(0, 0, 1)}</g><g transform="translate(${320 - x} ${y}) scale(${s})">${head(0, 0, -1)}</g>`).join('')}${o(172, 148, 7, '#2a1c17', 2)}`;
  const village = `${p('M0 88C50 62 90 78 140 66C190 54 250 74 320 60V130H0Z', '#54786a', 2)}${tree(30, 112, 1.1)}${tree(292, 110, 1.25, '#3c7a4c')}${tree(196, 98, 0.75, '#3c7a4c')}${hut(82, 112, 0.95)}${hut(242, 112, 1.05)}${hut(150, 100, 0.6)}
${p('M0 116C60 106 116 104 138 108L112 132L0 164Z', '#9c6b3f')}${p('M320 116C260 106 204 104 182 108L208 132L320 164Z', '#8a5a34')}${crowdRow(20, 106, 118, 100, 9, 1.05)}${crowdRow(300, 106, 202, 100, 9, 1.05)}
${p('M138 108H182L320 164V180H0V164Z', '#c99f66')}${p('M96 134H224', 'none', 3, CREAM)}${p('M60 160C68 158 76 160 82 158M220 152C230 150 238 153 246 151M150 168C158 166 166 169 176 167', 'none', 1.8, '#7a5530')}${o(150, 146, 7, '#2a1c17', 2)}`;
  return make('0 0 320 180', hand(`${sky(ambience)}${venue === 'copan' ? court : village}`), 'place');
}

// --- Biens, ara, joueur ------------------------------------------------------------

const GOOD: Record<Good, string> = {
  cacao: `${p('M8 26C6 14 18 5 30 9C41 13 43 26 34 33C24 40 10 38 8 26Z', '#6b3a22', 2.6)}${p('M12 27C20 26 30 20 36 14', 'none', 2, '#c08a5c')}`,
  cloth: `${p('M6 14L30 7L42 15V33L18 41L6 33Z', CREAM, 2.6)}${p('M6 14L18 22L42 15M18 22V41', 'none', 2.4)}${p('M22 27l5-1.4v-3l4-1.2v3l6-1.8M22 35l16-5', 'none', 2.6, RED)}`,
  jade: `${o(24, 24, 17, JADE, 2.6)}${o(24, 24, 5.5, CREAM, 2.4)}${p('M13 18C16 12 21 10 26 11', 'none', 2.6, '#a8dcc2')}`,
};
export const goodIcon = (g: Good): SVGElement => make('0 0 48 48', hand(GOOD[g]), 'good');

export const macaw = (): SVGElement => make('0 0 240 200', hand(`${fan(86, 92, -118, -8, 8, 86, [RED, OCHRE, BLUE])}${p('M60 176C40 130 48 72 96 50C130 36 164 52 172 82C186 82 212 96 214 128C214 146 206 158 196 164C196 142 186 130 168 130C166 150 158 168 146 178Z', RED)}
${p('M170 82C194 80 216 98 215 128C214 146 206 158 196 164C196 142 186 130 164 130C156 112 158 92 170 82Z', '#2b1d18')}${p('M172 88C190 88 204 100 207 118', 'none', 4, '#7d6250')}${p('M164 130C166 146 174 154 186 154C184 142 178 132 168 130Z', '#2b1d18')}${p('M112 78C130 64 158 72 162 88C162 112 150 128 130 124C110 118 102 94 112 78Z', CREAM)}${o(136, 90, 11, OCHRE)}${o(137, 90, 4.5, INK, 0)}${p('M118 108C126 112 136 112 146 108M122 116C130 118 138 118 144 115', 'none', 2, RED)}${p('M68 118C74 126 82 128 88 124M64 138C72 146 82 148 90 142M66 158C74 164 84 164 92 160M84 100C88 106 96 108 100 104', 'none', 3, DEEP)}`), 'macaw');

/** Joueur un genou au sol, la hanche vers la balle. Dessin du jeu, d'après la posture connue par plusieurs vases. */
export const kneeling = (): SVGElement => make('0 0 330 260', hand(`${o(278, 118, 42, '#2f211c', 3.4)}${p('M250 104C258 86 278 80 296 88', 'none', 5, '#6d5143')}
${fan(116, 56, -84, 6, 7, 62, [QUETZAL, OCHRE, RED])}
${p('M118 132C92 128 70 142 48 166C40 174 26 176 20 184C24 194 38 194 50 188C74 176 96 164 118 160Z', SKIN)}${p('M52 162L64 180M58 156L70 174', 'none', 5, CREAM)}
${p('M124 196C104 206 84 214 66 232C58 240 44 240 36 246L38 254H86C106 246 130 236 148 224Z', SKIN2)}${p('M72 226L86 246', 'none', 6, CREAM)}
${p('M168 194C196 188 220 192 226 204C230 216 222 232 218 244C228 246 240 248 244 254H196C196 240 198 224 196 216C184 220 168 222 156 222Z', SKIN)}${p('M200 196C214 192 228 198 228 210C224 222 208 222 200 216Z', CREAM)}${p('M206 200V216M214 198V218M221 200V215', 'none', 1.8)}
${p('M122 104C140 94 170 98 180 112C186 128 184 146 180 160H122C114 142 114 118 122 104Z', SKIN)}
${p('M112 148C136 138 172 138 192 150C200 168 198 190 190 206C164 218 132 216 112 204C104 186 104 164 112 148Z', OCHRE, 3.6)}${p('M108 166C136 156 174 158 197 168M107 186C136 178 172 180 196 188', 'none', 3)}${[[124, 157], [144, 153], [166, 155], [184, 163], [120, 176], [140, 171], [160, 171], [180, 178], [126, 198], [148, 197], [170, 199]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="4.6" ry="3.4" fill="${INK}"/>`).join('')}
${p('M118 206C128 214 170 214 184 206L178 236C164 230 150 240 142 234C134 240 126 232 120 234Z', RED)}
${p('M170 110C190 116 206 132 214 150C220 158 218 168 210 168C196 156 180 146 166 140Z', SKIN)}${p('M204 144L212 160M198 138L206 154', 'none', 4.5, CREAM)}
<g transform="translate(66 -6) scale(.62)">${p(FACE, SKIN)}${p('M94 50C72 56 58 88 60 118C64 128 72 124 76 112C86 90 106 76 126 74C118 58 106 48 94 50Z', HAIR, 4)}${p('M56 98C76 70 108 58 132 70L140 86C112 76 82 86 60 114Z', RED, 4)}${features(SKIN2)}${spool(JADE, 14)}</g>${beads([[112, 122], [120, 128], [130, 130], [139, 127]], JADE, 5)}`), 'kneeling');

/** Coup de pinceau sous le choix actif : trait qui se dessine de gauche à droite. */
export const stroke = (): SVGElement => make('0 0 300 14', '<path pathLength="1" d="M3 8C40 4 88 9 132 6C178 3 228 8 297 5" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path pathLength="1" d="M14 11C90 9 170 12 250 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>', 'pz-stroke');

/** Coup de pinceau large, en masque CSS : bouts effilochés, bords irréguliers. */
export function swash(seed: number): string {
  let s = seed; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  let d = ''; const rows = 13;
  for (let i = 0; i < rows; i++) {
    const mid = 1 - Math.abs(i / (rows - 1) - 0.5) * 2; const y = 3 + (i / rows) * 74; const a = 4 + (1 - mid) * 10 + r() * 13; const b = 396 - (1 - mid) * 12 - r() * 20; const t = 7.2 + r() * 1.8;
    d += `M${a.toFixed(1)} ${(y + 1).toFixed(1)}C${100 + r() * 40} ${(y - r() * 2.2).toFixed(1)} ${250 + r() * 40} ${(y + r() * 2.2).toFixed(1)} ${b.toFixed(1)} ${y.toFixed(1)}L${(b - 5 - r() * 9).toFixed(1)} ${(y + t).toFixed(1)}C270 ${(y + t + r() * 1.6).toFixed(1)} 130 ${(y + t - r() * 1.6).toFixed(1)} ${(a + 3 + r() * 8).toFixed(1)} ${(y + t).toFixed(1)}Z`;
  }
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 80' preserveAspectRatio='none'><path d='${d}'/></svg>`)}")`;
}
