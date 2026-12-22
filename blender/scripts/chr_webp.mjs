// png -> webp : node chr_webp.mjs in.png out.webp qualité
import sharp from 'sharp'; const [, , i, o, q = '85'] = process.argv; const r = await sharp(i).removeAlpha().webp({ quality: +q, effort: 6 }).toFile(o); console.log(o.split('/').pop(), `${r.width}x${r.height}`, (r.size / 1024 | 0) + ' Ko');
