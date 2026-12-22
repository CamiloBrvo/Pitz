/** Navigation des menus au clavier et à la manette : le focus va vers l'élément voisin dans la direction demandée. */
type Dir = 'up' | 'down' | 'left' | 'right';
const DIRS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const FIRST_REPEAT = 0.42; const REPEAT = 0.13;

export interface Nav { frame(dt: number): void }

export function createNav(root: HTMLElement, active: () => boolean, back: () => void, moved: () => void): Nav {
  let held: Dir | null = null; let wait = 0; let aHeld = true; let bHeld = true;

  const items = (): HTMLElement[] =>
    [...root.querySelectorAll<HTMLElement>('button:not([disabled]), input, a[href]')].filter((e) => e.offsetParent !== null);

  function go(dir: Dir): void {
    const cur = document.activeElement as HTMLElement | null;
    const all = items();
    if (!cur || !root.contains(cur)) { all[0]?.focus(); return; }
    if (cur instanceof HTMLInputElement && cur.type === 'range' && (dir === 'left' || dir === 'right')) {
      if (dir === 'left') cur.stepDown(); else cur.stepUp();
      cur.dispatchEvent(new Event('input')); return;
    }
    const a = cur.getBoundingClientRect(); const ax = (a.left + a.right) / 2; const ay = (a.top + a.bottom) / 2;
    const horizontal = dir === 'left' || dir === 'right'; const sign = dir === 'left' || dir === 'up' ? -1 : 1;
    let best: HTMLElement | null = null; let bestCost = Infinity;
    for (const e of all) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect(); const dx = (b.left + b.right) / 2 - ax; const dy = (b.top + b.bottom) / 2 - ay;
      const main = (horizontal ? dx : dy) * sign;
      if (main < 4) continue;
      // Les éléments alignés passent d'abord : le chevauchement annule l'écart de côté.
      const over = horizontal ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
      if (horizontal && over <= 0 && Math.abs(dy) > main) continue;
      const cost = main + (over > 0 ? 0 : Math.abs(horizontal ? dy : dx) * 2 + 40);
      if (cost < bestCost) { bestCost = cost; best = e; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); moved(); }
  }

  root.addEventListener('keydown', (e) => {
    if (!active() || e.defaultPrevented) return;
    const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range';
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); return; }
    const d = DIRS[e.key];
    if (!d || (typing && (d === 'left' || d === 'right'))) return;
    if (e.target instanceof HTMLInputElement && e.target.type === 'range' && (d === 'left' || d === 'right')) return;
    e.preventDefault(); go(d);
  });

  return {
    frame(dt) {
      if (!active()) { aHeld = bHeld = true; held = null; return; }
      let dir: Dir | null = null; let a = false; let b = false;
      for (const g of navigator.getGamepads?.() ?? []) {
        if (!g?.connected) continue;
        const p = (i: number): boolean => g.buttons[i]?.pressed ?? false;
        const x = g.axes[0] ?? 0; const y = g.axes[1] ?? 0;
        if (p(12) || y < -0.6) dir = 'up'; else if (p(13) || y > 0.6) dir = 'down';
        else if (p(14) || x < -0.6) dir = 'left'; else if (p(15) || x > 0.6) dir = 'right';
        a ||= p(0); b ||= p(1);
      }
      if (dir !== held) { held = dir; wait = FIRST_REPEAT; if (dir) go(dir); } else if (dir && (wait -= dt) <= 0) { wait = REPEAT; go(dir); }
      if (a && !aHeld) { const el = document.activeElement; if (el instanceof HTMLElement && root.contains(el)) el.click(); else items()[0]?.focus(); }
      if (b && !bHeld) back();
      aHeld = a; bHeld = b;
    },
  };
}
