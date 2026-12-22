import * as THREE from 'three/webgpu';
import { attribute, color, float, instanceIndex, length, mix, positionLocal, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import { DT, PHYSICS, Path, halfAt, type GameSessionLike } from './session-like.ts';
import type { Settings } from '../app/contracts.ts';

const N = 260;

/** Poussière : un seul maillage instancié, tableau circulaire. */
class Dust {
  readonly mesh: THREE.InstancedMesh;
  readonly #vel = new Float32Array(N * 3); readonly #pos = new Float32Array(N * 3); readonly #age = new Float32Array(N).fill(9); readonly #life = new Float32Array(N).fill(1); readonly #size = new Float32Array(N);
  readonly #fade: THREE.InstancedBufferAttribute;
  #n = 0; readonly #m = new THREE.Matrix4(); readonly #s = new THREE.Vector3(); readonly #p = new THREE.Vector3();
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1);
    this.#fade = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); this.#fade.setUsage(THREE.DynamicDrawUsage); g.setAttribute('fade', this.#fade);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const d = length(uv().sub(0.5)).mul(2);
    m.colorNode = color(0xd9bd94); m.opacityNode = smoothstep(1, 0.1, d).mul(attribute<'float'>('fade', 'float')).mul(0.42);
    this.mesh = new THREE.InstancedMesh(g, m, N); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.#s.setScalar(0); for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, this.#m.makeScale(0, 0, 0));
  }
  burst(x: number, y: number, z: number, n: number, speed: number, size: number): void {
    for (let i = 0; i < n; i++) {
      const k = this.#n; this.#n = (k + 1) % N; const a = Math.random() * 6.283; const r = speed * (0.3 + Math.random() * 0.7); const j = k * 3;
      this.#pos[j] = x; this.#pos[j + 1] = y; this.#pos[j + 2] = z;
      this.#vel[j] = Math.cos(a) * r; this.#vel[j + 1] = Math.random() * speed * 0.55; this.#vel[j + 2] = Math.sin(a) * r;
      this.#age[k] = 0; this.#life[k] = 0.45 + Math.random() * 0.75; this.#size[k] = size * (0.6 + Math.random() * 0.8);
    }
  }
  update(dt: number, cam: THREE.Camera): void {
    const drag = Math.exp(-3.4 * dt);
    for (let i = 0; i < N; i++) {
      const u = (this.#age[i] += dt) / this.#life[i]; const j = i * 3;
      if (u >= 1) { if (this.#fade.array[i] !== 0) { this.#fade.array[i] = 0; this.mesh.setMatrixAt(i, this.#m.makeScale(0, 0, 0)); } continue; }
      for (let c = 0; c < 3; c++) { this.#vel[j + c] *= drag; this.#pos[j + c] += this.#vel[j + c] * dt; }
      this.#fade.array[i] = (1 - u) * (1 - u); this.#s.setScalar(this.#size[i] * (0.5 + u * 1.7));
      this.mesh.setMatrixAt(i, this.#m.compose(this.#p.fromArray(this.#pos, j), cam.quaternion, this.#s));
    }
    this.mesh.instanceMatrix.needsUpdate = true; this.#fade.needsUpdate = true;
  }
}

export class Effects {
  readonly group = new THREE.Group();
  readonly ball: THREE.Group;
  readonly dust = new Dust();
  readonly #shadow: THREE.Mesh; readonly #marker: THREE.Mesh; readonly #ring: THREE.Mesh; readonly #outline: THREE.Mesh; readonly #macaw: THREE.Mesh;
  readonly #mk = uniform(0); readonly #timing = uniform(0); readonly #shadowK = uniform(1); readonly #macawK = uniform(0);
  readonly #path = new Path(220); #next = 0;
  readonly #trail: THREE.InstancedMesh; readonly #hist = new Float32Array(14 * 3); #ti = 0; readonly #trailK = uniform(0);
  readonly #m = new THREE.Matrix4(); readonly #spin = new THREE.Quaternion(); readonly #ax = new THREE.Vector3();
  readonly #goal = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 8, 40), new THREE.MeshBasicNodeMaterial({ color: 0x7fe0c0 }));
  readonly land = { x: 0, z: 0, t: 0, on: false };

  constructor(ballModel?: THREE.Object3D) {
    this.ball = new THREE.Group();
    if (ballModel) this.ball.add(ballModel);
    else { const b = new THREE.Mesh(new THREE.SphereGeometry(PHYSICS.ball.radius, 32, 20), new THREE.MeshStandardNodeMaterial({ color: 0x1c1613, roughness: 0.62 })); b.castShadow = true; this.ball.add(b); }
    const flat = (size: number, order: number): [THREE.Mesh, THREE.MeshBasicNodeMaterial] => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2); const me = new THREE.Mesh(g, m); me.renderOrder = order; me.position.y = 0.012; return [me, m];
    };
    const r = length(uv().sub(0.5)).mul(2);
    const [sh, sm] = flat(1, 1); sm.colorNode = vec3(0.05, 0.025, 0.015); sm.opacityNode = smoothstep(1, 0.15, r).mul(this.#shadowK); this.#shadow = sh;
    const [mk, mm] = flat(1.1, 2); mm.colorNode = color(0xfff0cf); mm.opacityNode = smoothstep(0.08, 0.03, r.sub(0.86).abs()).add(smoothstep(0.13, 0.08, r)).mul(this.#mk); this.#marker = mk;
    const [rg, rm] = flat(3.4, 2); const rad = mix(float(0.32), float(0.96), this.#timing); rm.colorNode = color(0xffc56b); rm.opacityNode = smoothstep(0.022, 0.006, r.sub(rad).abs()).mul(this.#mk).mul(0.9); this.#ring = rg;
    const om = new THREE.MeshBasicNodeMaterial({ color: 0xfff3d8, side: THREE.BackSide }); this.#outline = new THREE.Mesh(new THREE.SphereGeometry(PHYSICS.ball.radius * 1.22, 20, 14), om); this.ball.add(this.#outline);
    const am = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }); am.colorNode = color(0xffd98a); am.opacityNode = smoothstep(0.1, 0.02, r.sub(0.8).abs()).mul(this.#macawK);
    this.#macaw = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), am); this.#macaw.renderOrder = 5;
    const tm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); tm.positionNode = positionLocal; tm.colorNode = vec4(0.95, 0.8, 0.58, 1); tm.opacityNode = float(instanceIndex).div(14).mul(this.#trailK);
    this.#trail = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), tm, 14); this.#trail.frustumCulled = false; this.#trail.renderOrder = 2;
    this.#goal.visible = false;
    this.group.add(this.#goal, this.ball, this.#shadow, this.#marker, this.#ring, this.#macaw, this.#trail, this.dust.mesh);
  }

  /** Repère du didacticiel : à plat au sol, face à l'allée en hauteur. */
  target(p: Readonly<{ x: number; y: number; z: number }> | null, strong: boolean, time: number): void {
    this.#goal.visible = p !== null; if (!p) return;
    const flat = p.y < 0.5; this.#goal.position.set(p.x, Math.max(0.05, p.y), p.z); this.#goal.rotation.set(flat ? Math.PI / 2 : 0, flat ? 0 : Math.PI / 2, 0);
    this.#goal.scale.setScalar((strong ? 1.25 : 1) + Math.sin(time * 5) * (strong ? 0.14 : 0.06));
  }

  update(dt: number, s: GameSessionLike, ball: THREE.Vector3, cam: THREE.Camera, set: Settings, aimed: { x: number; y: number; z: number } | null, scale: number): void {
    const st = s.match.state; const b = st.ball; const me = st.players[s.localId];
    this.ball.position.copy(ball);
    const w = this.#ax.set(b.wx, b.wy, b.wz); const wl = w.length();
    if (wl > 0.01 && !s.paused) this.ball.quaternion.premultiply(this.#spin.setFromAxisAngle(w.divideScalar(wl), wl * dt));
    this.#outline.visible = set.ballOutline;
    const g = 0; this.#shadow.position.set(ball.x, 0.012 + g, ball.z); const h = Math.max(0, ball.y - 0.1);
    this.#shadow.scale.setScalar(0.34 + h * 0.13); this.#shadowK.value = Math.max(0.16, 0.72 - h * 0.12);
    this.#shadow.visible = Math.abs(ball.x) < 3.5 || Math.abs(ball.z) > 14;
    // Point de chute : seulement quand la balle vient dans notre camp ou y retombe.
    this.#next -= dt;
    const live = st.phase === 'rally' || (st.phase === 'serve' && st.tossed);
    if (this.#next <= 0) {
      this.#next = 0.05; this.#path.run(b, 1); const i = this.#path.firstBounce; this.land.on = live && i > 0 && set.landingMarker !== 'off';
      if (i > 0) { this.land.x = this.#path.x[i]; this.land.z = this.#path.z[i]; this.land.t = i * DT; }
    } else this.land.t -= dt * scale;
    const ours = halfAt(this.land.z) === me.team; const full = set.landingMarker === 'full';
    this.#mk.value += ((this.land.on ? (full ? (ours ? 0.95 : 0.4) : 0.32) : 0) - this.#mk.value) * Math.min(1, dt * 14);
    this.#marker.position.set(this.land.x, 0.014, this.land.z); this.#ring.position.set(this.land.x, 0.016, this.land.z);
    this.#ring.visible = full && ours; this.#timing.value = Math.min(1, Math.max(0, this.land.t / 1.3));
    this.#macawK.value += ((aimed ? 0.75 : 0) - this.#macawK.value) * Math.min(1, dt * 12);
    if (aimed) { this.#macaw.position.set(aimed.x, aimed.y, aimed.z); this.#macaw.quaternion.copy(cam.quaternion); }
    const v = Math.hypot(b.vx, b.vy, b.vz); this.#trailK.value += (Math.min(0.34, Math.max(0, (v - 9) * 0.055)) - this.#trailK.value) * Math.min(1, dt * 8);
    this.#ti += dt; if (this.#ti > 1 / 90) { this.#ti = 0; this.#hist.copyWithin(0, 3); this.#hist[39] = ball.x; this.#hist[40] = ball.y; this.#hist[41] = ball.z;
      for (let i = 0; i < 14; i++) { const k = 0.25 + i * 0.05; this.#trail.setMatrixAt(i, this.#m.makeScale(k, k, k).setPosition(this.#hist[i * 3], this.#hist[i * 3 + 1], this.#hist[i * 3 + 2])); } this.#trail.instanceMatrix.needsUpdate = true; }
    this.dust.update(dt, cam);
  }
}
