/** Commandes tactiles posées sur le jeu : joystick à gauche, visée à droite, boutons au pouce. */
import { t, type Key } from './i18n/index.ts';

export interface TouchHandlers {
  look(dx: number): void;
  strike(on: boolean): void;
  dive(on: boolean): void;
  call(on: boolean): void;
  pause(): void;
}
export interface TouchPad {
  x: number; y: number; sprint: boolean;
  show(on: boolean): void;
  reset(): void;
}

const RADIUS = 56;

export function createTouch(on: TouchHandlers): TouchPad {
  const el = document.createElement('div');
  el.className = 'pz-touch'; el.hidden = true;
  const stick = document.createElement('div'); stick.className = 'pz-stick';
  const knob = document.createElement('i'); stick.append(knob);
  el.append(stick);

  const pad: TouchPad = {
    x: 0, y: 0, sprint: false,
    show(v) {
      el.hidden = !v;
      if (v) for (const [b, k] of buttons) { b.textContent = t(k); }
      if (!v) pad.reset();
    },
    reset() {
      pad.x = pad.y = 0; pad.sprint = false; moveId = -1; lookId = -1;
      knob.style.transform = ''; stick.classList.remove('on', 'run'); stick.style.left = stick.style.top = '';
    },
  };

  const buttons: [HTMLButtonElement, Key][] = [];
  function button(cls: string, key: Key, press: (v: boolean) => void, aims = false): void {
    const b = document.createElement('button');
    b.type = 'button'; b.tabIndex = -1; b.className = `pz-tb ${cls}`; b.textContent = t(key);
    buttons.push([b, key]);
    let id = -1; let last = 0;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (id !== -1) return;
      id = e.pointerId; last = e.clientX; b.classList.add('on'); capture(b, id); press(true);
    });
    // On peut viser en gardant le pouce sur le bouton de frappe.
    b.addEventListener('pointermove', (e) => { if (aims && e.pointerId === id) { on.look(e.clientX - last); last = e.clientX; } });
    const up = (e: PointerEvent): void => { if (e.pointerId === id) { id = -1; b.classList.remove('on'); press(false); } };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    el.append(b);
  }
  button('strike', 'touch.strike', on.strike, true);
  button('dive', 'touch.dive', on.dive);
  button('call', 'touch.call', on.call);
  button('pause', 'touch.pause', (v) => { if (v) on.pause(); });

  let moveId = -1; let lookId = -1; let ox = 0; let oy = 0; let lx = 0;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (e.clientX < window.innerWidth * 0.42) {
      if (moveId !== -1) return;
      moveId = e.pointerId; ox = e.clientX; oy = e.clientY;
      stick.style.left = `${ox}px`; stick.style.top = `${oy}px`; stick.classList.add('on');
    } else {
      if (lookId !== -1) return;
      lookId = e.pointerId; lx = e.clientX;
    }
    capture(el, e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId === moveId) {
      const dx = e.clientX - ox; const dy = e.clientY - oy; const d = Math.hypot(dx, dy);
      const k = d > RADIUS ? RADIUS / d : 1; const m = d < 7 ? 0 : 1;
      pad.x = (dx * k * m) / RADIUS; pad.y = (-dy * k * m) / RADIUS; pad.sprint = d > RADIUS * 1.25;
      stick.classList.toggle('run', pad.sprint);
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    } else if (e.pointerId === lookId) { on.look(e.clientX - lx); lx = e.clientX; }
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId === moveId) {
      moveId = -1; pad.x = pad.y = 0; pad.sprint = false;
      knob.style.transform = ''; stick.classList.remove('on', 'run'); stick.style.left = stick.style.top = '';
    } else if (e.pointerId === lookId) lookId = -1;
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  document.body.append(el);
  return pad;
}

function capture(el: HTMLElement, id: number): void { try { el.setPointerCapture(id); } catch { /* pointeur simulé */ } }
