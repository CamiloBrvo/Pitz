import type { ActionName, Controls, Settings } from '../app/contracts.ts';

const MOUSE = 0.0022;
const PAD_TURN = 2.7;
const EDGE_TURN = 1.9;
const LIMIT = (100 * Math.PI) / 180;
const DEAD = 0.18;

type Device = Controls['device'];

/** Zone morte puis courbe douce, pour viser finement au centre du manche. */
const shape = (v: number): number => {
  const a = Math.abs(v);
  return a < DEAD ? 0 : Math.sign(v) * ((a - DEAD) / (1 - DEAD));
};

/**
 * Bouton à mémoire : un appui plus court qu'un pas de simulation reste vrai pendant un pas.
 * `take` lit la valeur du pas et consomme la mémoire.
 */
class Latch {
  sources = 0;
  latched = false;
  press(bit: number): void { if (!(this.sources & bit)) this.latched = true; this.sources |= bit; }
  release(bit: number): void { this.sources &= ~bit; }
  set(bit: number, down: boolean): void { if (down) this.press(bit); else this.release(bit); }
  take(): boolean { const v = this.sources !== 0 || this.latched; this.latched = false; return v; }
  clear(): void { this.sources = 0; this.latched = false; }
}

const KEYS = 1; const PAD = 2;

let active: Controls | null = null;
/** Commandes créées en dernier : l'interface s'y relie seule. */
export const activeControls = (): Controls | null => active;

export function createControls(canvas: HTMLElement, settings: Settings): Controls {
  const down = new Set<string>();
  const strike = new Latch(); const lob = new Latch(); const drop = new Latch(); const dive = new Latch(); const call = new Latch();
  let device: Device = 'keyboard';
  let enabled = false;
  let yaw = 0; let base = 0; let glide = false;
  let mouseX = 0.5; let mouseOver = false; let mouseUsed = false;
  let padX = 0; let padY = 0; let padSprint = false; let padSprintHeld = false; let padStart = false; let padPresent = false;
  /** Boutons déjà tenus quand les commandes s'activent : ignorés jusqu'à leur relâchement. */
  const muted = new Set<string>();
  const pressed = (b: GamepadButton | undefined): boolean => !!b && (b.pressed || b.value > 0.3);
  let lastPause = -1e9;

  const isDown = (a: ActionName): boolean => settings.keys[a].some((k) => down.has(k));
  const turn = (d: number): void => { if (d) glide = false; yaw = Math.min(base + LIMIT, Math.max(base - LIMIT, yaw + d)); };
  const locked = (): boolean => document.pointerLockElement === canvas;
  const use = (d: Device): void => { device = d; };
  const pause = (): void => {
    const now = performance.now();
    if (!enabled || now - lastPause < 300) return;
    lastPause = now; api.onPause?.();
  };
  const lock = (): void => {
    if (locked() || !canvas.requestPointerLock) return;
    // Refus fréquent (iframe, délai après Échap) : on garde alors la souris libre et les bords d'écran.
    try { (canvas.requestPointerLock() as Promise<void> | undefined)?.catch?.(() => { /* souris libre */ }); } catch { /* idem */ }
  };

  function code(c: string, on: boolean): boolean {
    const k = settings.keys;
    if (on) down.add(c); else down.delete(c);
    let known = false;
    if (k.strike.includes(c)) { strike.set(KEYS, on || isDown('strike')); known = true; }
    if (k.lob.includes(c)) { lob.set(KEYS, on || isDown('lob')); known = true; }
    if (k.drop.includes(c)) { drop.set(KEYS, on || isDown('drop')); known = true; }
    if (k.dive.includes(c)) { dive.set(KEYS, on || isDown('dive')); known = true; }
    if (k.call.includes(c)) { call.set(KEYS, on || isDown('call')); known = true; }
    if (k.pause.includes(c)) { if (on) pause(); known = true; }
    return known || k.up.includes(c) || k.down.includes(c) || k.left.includes(c) || k.right.includes(c) || k.sprint.includes(c);
  }

  window.addEventListener('keydown', (e) => {
    // Une touche déjà prise par le menu (Échap qui referme la pause) ne doit pas la rouvrir.
    if (!enabled || e.defaultPrevented) return;
    if (e.repeat) { if (down.has(e.code)) e.preventDefault(); return; }
    if (code(e.code, true)) { use('keyboard'); e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => { code(e.code, false); });
  canvas.addEventListener('mousedown', (e) => {
    if (!enabled) return;
    use('keyboard'); mouseUsed = true; e.preventDefault(); code(`Mouse${e.button}`, true); lock();
  });
  window.addEventListener('mouseup', (e) => { code(`Mouse${e.button}`, false); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX / Math.max(1, window.innerWidth); mouseOver = true;
    if (!enabled) return;
    if (e.movementX) turn(e.movementX * MOUSE * settings.mouseSensitivity);
  });
  document.addEventListener('mouseleave', () => { mouseOver = false; });
  // Échap libère la souris sans envoyer de touche : c'est notre signal de pause.
  let wasLocked = false; let releasing = false;
  document.addEventListener('pointerlockchange', () => {
    // Libération demandée par le jeu (fin, relance) : ce n'est pas une pause.
    if (wasLocked && !locked() && !releasing) pause();
    wasLocked = locked(); releasing = false;
    // La capture arrive après coup : si un menu s'est ouvert entre-temps, on lui rend le pointeur.
    if (wasLocked && !enabled) { releasing = true; document.exitPointerLock(); }
  });
  const forget = (): void => { down.clear(); strike.clear(); lob.clear(); drop.clear(); dive.clear(); call.clear(); padX = padY = 0; };
  window.addEventListener('blur', forget);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  function pollPad(dt: number): void {
    padPresent = false;
    const pads = navigator.getGamepads?.() ?? [];
    for (const g of pads) {
      if (!g || !g.connected) continue;
      padPresent = true;
      const b = g.buttons;
      if (muted.size) b.forEach((x, i) => { if (!pressed(x)) muted.delete(`${g.index}.${i}`); });
      const free = (i: number): boolean => !muted.has(`${g.index}.${i}`);
      const hit = (i: number): boolean => free(i) && (b[i]?.pressed ?? false);
      const lx = shape(g.axes[0] ?? 0); const ly = shape(g.axes[1] ?? 0); const rx = shape(g.axes[2] ?? 0);
      const pull = (i: number): boolean => free(i) && (b[i]?.value ?? 0) > 0.3; const fire = pull(7); const high = hit(5); const soft = pull(6);
      if (lx || ly || rx || fire || high || soft || hit(0) || hit(2) || hit(9)) use('gamepad');
      if (device === 'gamepad') {
        padX = lx; padY = -ly;
        turn(rx * Math.abs(rx) ** 0.6 * PAD_TURN * settings.mouseSensitivity * dt);
      } else { padX = padY = 0; }
      strike.set(PAD, fire); lob.set(PAD, high); drop.set(PAD, soft); dive.set(PAD, hit(0)); call.set(PAD, hit(2));
      // L3 bascule le sprint ; relâcher le manche l'arrête.
      if (hit(10) && !padSprintHeld) padSprint = !padSprint;
      padSprintHeld = hit(10);
      if (!lx && !ly) padSprint = false;
      if (hit(9) && !padStart) pause();
      padStart = hit(9);
      return;
    }
    if (padX || padY || padSprint) { padX = padY = 0; padSprint = false; }
    strike.release(PAD); lob.release(PAD); drop.release(PAD); dive.release(PAD); call.release(PAD);
  }

  const TRIGGERS = [[strike, 'flat'], [lob, 'high'], [drop, 'soft']] as const; const was = [false, false, false]; let shot: 'flat' | 'high' | 'soft' = 'flat';
  const api: Controls = {
    get yaw() { return yaw; },
    get device() { return device; },
    get enabled() { return enabled; },
    set enabled(v: boolean) {
      if (v === enabled) return;
      forget(); muted.clear();
      if (v) for (const g of navigator.getGamepads?.() ?? []) if (g?.connected) g.buttons.forEach((b, i) => { if (pressed(b)) muted.add(`${g.index}.${i}`); });
      padStart = false; padSprint = padSprintHeld = false;
      enabled = v;
      if (v) { if (mouseUsed || device === 'keyboard') lock(); } else if (locked()) { releasing = true; document.exitPointerLock(); }
    },
    onPause: null,
    poll(dt) {
      if (!enabled) return;
      if (glide) { yaw += (base - yaw) * (1 - Math.exp(-dt * 7)); if (Math.abs(base - yaw) < 0.002) { yaw = base; glide = false; } }
      pollPad(dt);
      if (device === 'keyboard' && mouseOver && !locked()) {
        if (mouseX < 0.03) turn(-EDGE_TURN * dt); else if (mouseX > 0.97) turn(EDGE_TURN * dt);
      }
    },
    read(out) {
      let r = 0; let f = 0; let sprint = false;
      if (enabled) {
        r = (isDown('right') ? 1 : 0) - (isDown('left') ? 1 : 0) + padX;
        f = (isDown('up') ? 1 : 0) - (isDown('down') ? 1 : 0) + padY;
        const l = Math.hypot(r, f);
        if (l > 1) { r /= l; f /= l; }
        sprint = isDown('sprint') || padSprint;
      }
      const s = Math.sin(yaw); const c = Math.cos(yaw);
      out.moveX = f * s + r * c; out.moveZ = -f * c + r * s;
      out.aimYaw = yaw; out.sprint = sprint;
      // Trois boutons, un même geste : tenir, viser, relâcher. Le bouton choisit la frappe.
      // Le dernier pressé l'emporte ; en relâcher un sur deux ne change rien.
      let any = false; for (let i = 0; i < 3; i++) { const on = TRIGGERS[i][0].take(); if (on && !was[i]) shot = TRIGGERS[i][1]; was[i] = on; any ||= on; }
      out.strike = any && enabled; out.shot = shot;
      out.dive = dive.take() && enabled; out.callBall = call.take() && enabled;
    },
    reset(y) { base = y; yaw = y; glide = false; },
    recentre(y) { base = y; glide = true; },
    rumble(strength, ms) {
      const s = Math.min(1, Math.max(0, strength));
      if (device !== 'gamepad' || !padPresent) return;
      for (const g of navigator.getGamepads()) {
        g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: s * 0.5 })
          .catch(() => { /* manette sans moteur */ });
      }
    },
  };
  active = api;
  return api;
}
