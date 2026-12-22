// Mesure un préréglage dans Chrome : node tools/measure.ts [low|medium|high] [webgl] [largeur] [hauteur] [image.png] [options de page, ex. amb=noon] [detail]
// DYN=1 laisse la résolution interne s'adapter. Écran ordinaire par défaut ; DPR=2 devant la commande pour un écran haute densité. Serveur de développement requis. « Coût » = rendu + attente de la carte graphique, sans la limite des 60 images/s de l'écran.
import { chromium } from '@playwright/test';
const [q = 'high', gl = '', w = '1280', h = '720', out = '', extra = '', detail = ''] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.DPR ?? 1) }); const err: string[] = []; p.on('pageerror', (e) => err.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') err.push(m.text()); });
// Le rechargement à chaud est coupé : une modification en cours de mesure ne la fausse pas.
await p.routeWebSocket(/:5180/, () => undefined);
await p.addInitScript(`localStorage.setItem('pitz.settings.v1', JSON.stringify({ quality: '${q}', dynamicResolution: ${process.env.DYN === '1'} }))`);
await p.goto(`http://localhost:5180/?auto=1&stats=1&cine=0${gl === 'webgl' ? '&webgl=1' : ''}${extra ? `&${extra}` : ''}`); await p.waitForFunction('window.pitz?.session', undefined, { timeout: 30000 }); await p.waitForTimeout(8000);
const r = await p.evaluate(`new Promise((ok)=>{const i=pitz.stage.renderer.info.render;const t=[],n=[],c=[];let l=performance.now();const f=(k)=>{t.push(k-l);l=k;n.push(i.triangles);c.push(i.drawCalls);t.length<480?requestAnimationFrame(f):ok({t:t.sort((a,b)=>a-b),tri:Math.max(...n),calls:Math.max(...c)})};requestAnimationFrame(f)})`) as { t: number[]; tri: number; calls: number };
const cost = await p.evaluate(`(async()=>{const s=pitz.stage,k=s.renderer.backend,g=k.gl,px=new Uint8Array(4),t=[];s.renderer.setAnimationLoop(null);for(let i=0;i<70;i++){const a=performance.now();s.renderer._nodes.nodeFrame.update();s.renderer.info.reset();s.render();if(k.device)await k.device.queue.onSubmittedWorkDone();else{g.bindFramebuffer(g.FRAMEBUFFER,null);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px)}if(i>9)t.push(performance.now()-a)}t.sort((a,b)=>a-b);return [t[30],t[57]]})()`) as number[];
console.log(`${q} ${gl || 'webgpu'} ${w}x${h} : médiane ${r.t[240].toFixed(1)} ms, 95 % ${r.t[456].toFixed(1)} ms ; coût ${cost[0].toFixed(1)} ms, 95 % ${cost[1].toFixed(1)} ms ; ${(r.tri / 1000).toFixed(0)}k triangles, ${r.calls} appels (maximum) ; résolution interne ${(100 * (await p.evaluate('pitz.stage.scale') as number)).toFixed(0)} %`);
console.log(await p.evaluate(`document.querySelector('pre').textContent`));
if (detail) {
  // Triangles dans le champ, par objet. « o » : projette aussi une ombre.
  const list = await p.evaluate(`(()=>{const T=pitz.stage.scene,c=pitz.follow.camera,o=[];let fr=null;T.traverseVisible((m)=>{if(!m.isMesh)return;const g=m.geometry,n=(g.index?g.index.count:g.attributes.position.count)/3*(m.isInstancedMesh?m.count:1);if(!g.boundingSphere)g.computeBoundingSphere();const s=(m.boundingSphere??g.boundingSphere).clone().applyMatrix4(m.matrixWorld);const e=c.projectionMatrix.clone().multiply(c.matrixWorldInverse).elements;let seen=true;if(m.frustumCulled)for(const [a,k] of [[0,1],[0,-1],[1,1],[1,-1]]){const x=e[3]+k*e[a],y=e[7]+k*e[4+a],z=e[11]+k*e[8+a],w=e[15]+k*e[12+a];if((x*s.center.x+y*s.center.y+z*s.center.z+w)/Math.hypot(x,y,z)<-s.radius)seen=false}o.push([n,(seen?'':'- ')+(m.castShadow?'o ':'')+(m.name||m.parent?.name||'?')+' '+(m.material.name||m.type)+(m.isInstancedMesh?' x'+m.count:'')])});return o.sort((a,b)=>b[0]-a[0]).map((x)=>x.join(' '))})()`) as string[];
  console.log(list.join('\n'));
}
console.log(err.join('\n') || 'console propre'); if (out) await p.screenshot({ path: out }); await b.close();
