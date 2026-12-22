import type { App } from './app.ts';
/** Panneau de mesure, touche F3 en développement ou ?stats. */
export function devPanel(app: App): void {
  const el = document.createElement('pre'); el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;margin:0;padding:6px 8px;background:#000a;color:#fd9;font:11px/1.35 ui-monospace,monospace;pointer-events:none';
  el.hidden = !new URLSearchParams(location.search).has('stats'); document.body.append(el);
  addEventListener('keydown', (e) => { if (e.code === 'F3') { e.preventDefault(); el.hidden = !el.hidden; } });
  setInterval(() => {
    if (el.hidden) return; const i = app.stage.renderer.info; const s = app.stats;
    el.textContent = `${app.stage.backend}  ${(1000 / s.frame).toFixed(0)} i/s  ${s.frame.toFixed(1)} ms\nsim ${s.sim.toFixed(2)} ms  rendu ${s.draw.toFixed(2)} ms  échelle ${app.stage.scale.toFixed(2)}\n${(i.render.triangles / 1000).toFixed(0)}k triangles  ${i.render.drawCalls} appels\ntextures ${i.memory.textures}  géométries ${i.memory.geometries}`;
  }, 400);
}
