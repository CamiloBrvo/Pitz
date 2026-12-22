/** Papier d'écorce du codex, peint au canvas : fibres, taches, plis, bord déchiré, filets rouges tremblés. */
import { rng } from '../audio/dsp.ts';

/** `folds` : nombre de volets du dépliant. `unit` : pixels par seizième de rem. */
export function paintSheet(cv: HTMLCanvasElement, w: number, h: number, folds: number, unit: number, seed = 5): void {
  // Tout est dessiné à l'échelle du texte : la fibre garde sa taille relative de 720p à 4K.
  const k = Math.min(2, devicePixelRatio || 1); const r = rng(seed);
  cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  const g = cv.getContext('2d'); if (!g || w < 40 || h < 40) return;
  g.scale(k * unit, k * unit); w /= unit; h /= unit;
  const u = Math.min(w, h) / 700; const m = 7 * Math.max(1, u);
  // Bord irrégulier : une marche au hasard, lissée.
  g.beginPath(); let first = true;
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number): void => {
    const l = Math.hypot(x1 - x0, y1 - y0); let d = 0; const n = Math.ceil(l / 9);
    for (let i = 0; i < n; i++) {
      d = d * 0.82 + (r() - 0.5) * 3.4; const bite = r() < 0.012 ? r() * 7 : 0; const q = m + d + bite; const t = i / n;
      const x = x0 + (x1 - x0) * t + nx * q; const y = y0 + (y1 - y0) * t + ny * q; if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
    }
  };
  edge(m, 0, w - m, 0, 0, 1); edge(w, m, w, h - m, -1, 0); edge(w - m, h, m, h, 0, -1); edge(0, h - m, 0, m, 1, 0);
  g.closePath(); g.save(); g.shadowColor = 'rgb(3 14 13 / .7)'; g.shadowBlur = 16 * k * unit; g.shadowOffsetY = 5 * k * unit; g.fillStyle = '#e4d2a6'; g.fill(); g.restore();
  g.save(); g.clip();
  const base = g.createLinearGradient(0, 0, w, h); base.addColorStop(0, '#eddfb9'); base.addColorStop(0.55, '#e5d3a6'); base.addColorStop(1, '#d8c08d'); g.fillStyle = base; g.fillRect(0, 0, w, h);
  // Grandes taches d'enduit et d'humidité.
  for (let i = 0; i < 26; i++) {
    const x = r() * w; const y = r() * h; const s = (40 + r() * 190) * Math.max(1, u); const c = g.createRadialGradient(x, y, 0, x, y, s); const warm = r() < 0.5;
    c.addColorStop(0, warm ? 'rgb(150 98 46 / .085)' : 'rgb(255 246 218 / .2)'); c.addColorStop(1, warm ? 'rgb(150 98 46 / 0)' : 'rgb(255 246 218 / 0)'); g.fillStyle = c; g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  // Fibres battues, surtout verticales.
  g.lineCap = 'round';
  for (let i = 0; i < (w * h) / 900; i++) {
    const x = r() * w; const y = r() * h; const l = 8 + r() * 44; const a = Math.PI / 2 + (r() - 0.5) * 0.7; const bend = (r() - 0.5) * 9;
    g.strokeStyle = r() < 0.55 ? `rgb(112 74 36 / ${0.035 + r() * 0.075})` : `rgb(255 248 226 / ${0.06 + r() * 0.16})`; g.lineWidth = 0.5 + r() * 1.1;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + bend, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // Plis du dépliant : une arête claire, une ombre.
  for (let i = 1; i < folds; i++) {
    const x = (w * i) / folds; const up = i % 2 === 1; const c = g.createLinearGradient(x - 46, 0, x + 46, 0);
    c.addColorStop(0, 'rgb(70 40 18 / 0)'); c.addColorStop(0.49, up ? 'rgb(70 40 18 / .2)' : 'rgb(255 248 224 / .34)'); c.addColorStop(0.51, up ? 'rgb(255 248 224 / .38)' : 'rgb(70 40 18 / .17)'); c.addColorStop(1, 'rgb(70 40 18 / 0)');
    g.fillStyle = c; g.fillRect(x - 46, 0, 92, h);
  }
  const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.56); v.addColorStop(0, 'rgb(92 52 22 / 0)'); v.addColorStop(1, 'rgb(92 52 22 / .34)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  g.restore();
  // Filets rouges peints à la main : un large, un fin.
  const band = (inset: number, width: number, alpha: number): void => {
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath(); const pts = [[inset, inset], [w - inset, inset], [w - inset, h - inset], [inset, h - inset], [inset, inset]];
      for (let s = 0; s < 4; s++) {
        const [ax, ay] = pts[s]; const [bx, by] = pts[s + 1]; const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 26);
        for (let i = 0; i <= n; i++) { const t = i / n; const x = ax + (bx - ax) * t + (r() - 0.5) * 1.3; const y = ay + (by - ay) * t + (r() - 0.5) * 1.3; if (s + i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      }
      g.strokeStyle = `rgb(140 32 22 / ${alpha})`; g.lineWidth = width * (pass ? 0.72 : 1); g.stroke();
    }
  };
  const s = Math.max(1, u); band(19 * s, 6 * s, 0.62); band(27.5 * s, 1.7 * s, 0.75);
  // Peinture usée : quelques éclats de papier par-dessus les filets.
  g.fillStyle = '#e6d6ac'; for (let i = 0; i < (w + h) / 5; i++) { const t = r(); const side = Math.floor(r() * 4); const q = (15 + r() * 9) * s; const x = side < 2 ? t * w : side === 2 ? q : w - q; const y = side < 2 ? (side ? h - q : q) : t * h; g.globalAlpha = 0.35 + r() * 0.5; g.fillRect(x, y, 1 + r() * 4, 0.8 + r() * 1.6); }
  g.globalAlpha = 1;
}
