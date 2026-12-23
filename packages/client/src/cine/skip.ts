/** Passer une scène : clavier, souris ou manette, dès l'appui. */
export class Skipper {
  /** 'all' : tout appui passe et reste invisible du jeu. 'soft' : pendant l'échange, seules les touches de validation passent. */
  mode: 'off' | 'soft' | 'all' = 'off';
  #pad = false;
  readonly fire: () => void; readonly #held: () => boolean;
  /** `held` : la partie est en pause, les appuis vont à son menu. */
  constructor(fire: () => void, held: () => boolean = () => false) {
    this.fire = fire; this.#held = held;
    addEventListener('keydown', (e) => {
      if (this.mode === 'off' || held() || e.metaKey || e.ctrlKey || e.altKey || /^(F\d+|Tab|Meta|Control|Alt|Shift)/.test(e.code)) return;
      if (this.mode === 'soft') { if (!e.repeat && /^(Space|Enter)$/.test(e.code)) this.fire(); return; }
      e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.fire();
    }, true);
    addEventListener('mousedown', (e) => {
      if (this.mode === 'off' || held()) return;
      if (this.mode === 'all') { e.preventDefault(); e.stopImmediatePropagation(); }
      this.fire();
    }, true);
  }
  /** La manette se lit à chaque image. Un bouton déjà tenu ne compte pas. */
  poll(): void {
    let down = false; const pads = navigator.getGamepads?.();
    if (pads) for (let i = 0; i < pads.length; i++) { const g = pads[i]; if (g?.connected) for (let b = 0; b < g.buttons.length; b++) if (g.buttons[b].pressed) down = true; }
    const hit = down && !this.#pad; this.#pad = down; if (hit && this.mode !== 'off' && !this.#held()) this.fire();
  }
}
