// Hati 3D (Three.js): siluet hati klasik yang dihaluskan, shading empuk, glossy merah,
// dengan halo cahaya hangat berbentuk hati di tepinya (gradasi seperti referensi).
// Dirender di canvas WebGL terpisah lalu digambar ke canvas utama (ikut terekam).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
const R = (a, b) => a + Math.random() * (b - a);

// Titik siluet hati; Chaikin 2x membulatkan ujung bawah & lekukan agar tidak kaku.
function heartPoints() {
  let p = [];
  for (let i = 0; i < 60; i++) {
    const t = i / 60 * Math.PI * 2;
    p.push([16 * Math.sin(t) ** 3 / 17, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17]);
  }
  for (let k = 0; k < 2; k++) {
    const o = [];
    p.forEach((a, i) => { const b = p[(i + 1) % p.length]; o.push([.75 * a[0] + .25 * b[0], .75 * a[1] + .25 * b[1]], [.25 * a[0] + .75 * b[0], .25 * a[1] + .75 * b[1]]); });
    p = o;
  }
  return p;
}
function makeHeart(pts) {
  const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
  let g = new THREE.ExtrudeGeometry(s, { depth: .22, bevelEnabled: true, bevelThickness: .14, bevelSize: .1, bevelSegments: 8 });
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4); g.computeVertexNormals(); // shading halus = tampak empuk
  g.center(); return g;
}
// Tekstur halo: siluet hati cream-oranye yang di-blur (bagian tengah ditutupi hati 3D, tepinya jadi gradasi cahaya).
function makeGlow(pts) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  const ys = pts.map(p => p[1]), cy = (Math.max(...ys) + Math.min(...ys)) / 2, S = 62;
  x.shadowColor = 'rgba(255,140,60,1)'; x.shadowBlur = 38; x.fillStyle = 'rgba(255,215,165,.95)';
  x.beginPath(); pts.forEach(([px, py], i) => { const X = 128 + px * S, Y = 128 - (py - cy) * S; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Hearts3D {
  constructor() {
    this.canvas = document.createElement('canvas');
    const r = this.r = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    r.setClearColor(0x000000, 0); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
    this.scene = new THREE.Scene();
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture;
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-1, 1.5, 2);
    this.scene.add(key, new THREE.AmbientLight(0xffffff, .4));
    this.cam = new THREE.OrthographicCamera(0, 1, 1, 0, -3000, 3000); // satuan = piksel canvas
    const pts = heartPoints(); this.geo = makeHeart(pts);
    this.mat = new THREE.MeshPhysicalMaterial({ color: 0xe0142c, emissive: 0x5a0a14, roughness: .15, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.3, transparent: true });
    this.glowMat = new THREE.SpriteMaterial({ map: makeGlow(pts), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
    this.items = []; this.w = this.h = 0; this.n = 0;
  }
  get count() { return this.items.length; }
  resize(w, h) { this.w = w; this.h = h; this.r.setSize(w, h, false); Object.assign(this.cam, { left: 0, right: w, top: h, bottom: 0 }); this.cam.updateProjectionMatrix(); }
  spawn(x, y) {
    const sc = this.h / 800, m = new THREE.Mesh(this.geo, this.mat.clone()), g = new THREE.Sprite(this.glowMat.clone());
    this.scene.add(m, g);
    const side = this.n++ % 2 ? 1 : -1;                  // bergantian kiri/kanan agar tidak menumpuk
    this.items.push({ m, g, x: x + side * R(10, 45) * sc, y, y0: y, vy: R(2.2, 3.4) * sc, size: R(15, 24) * sc, dir: side * R(.4, 1), ph: R(0, 6), seed: R(0, 6), spin: R(.025, .05), age: 0, a: 1 });
  }
  render(w, h) {
    if (w !== this.w || h !== this.h) this.resize(w, h);
    const sc = h / 800;
    for (const p of this.items) {
      p.age++; p.ph += p.spin;
      p.y -= p.vy * (.8 + .35 * Math.sin(p.ph * .9 + p.seed));          // kecepatan naik tidak konstan
      const prog = Math.max((p.y0 - p.y) / (h * .4), 0);
      p.x += p.dir * (.2 + prog * 1.3) * sc;                             // memencar pelan
      const pop = Math.min(p.age / 14, 1), eb = 1 + 2.7 * (pop - 1) ** 3 + 1.7 * (pop - 1) ** 2; // muncul dengan "pop" lembut
      const wob = Math.sin(p.ph * 1.6 + p.seed), beat = Math.sin(p.ph * 4 + p.seed);
      const x = p.x + wob * (8 + prog * 14) * sc, y = h - p.y, base = p.size * (1 + prog * .9) * eb;
      p.m.position.set(x, y, 0);
      p.m.scale.set(base * (1 + .07 * beat), base * (1 - .06 * beat), base); // denyut halus (squash & stretch)
      const roll = -p.dir * .15 + Math.sin(p.ph * 1.1) * .2;
      p.m.rotation.set(Math.sin(p.ph * 1.2 + p.seed) * .3, p.ph + Math.sin(p.ph * .7) * .6, roll);
      const f = prog < .8 ? 1 : Math.max(0, 1 - (prog - .8) / .6); p.a = f * f * (3 - 2 * f); // fade halus
      p.m.material.opacity = p.a;
      const gs = base * 3.7 * (1 + .08 * beat);
      p.g.position.set(x, y, -80); p.g.scale.set(gs, gs, 1); p.g.material.rotation = roll; p.g.material.opacity = p.a * (.75 + .2 * beat);
    }
    for (const p of this.items) if (p.a <= 0) { this.scene.remove(p.m, p.g); p.m.material.dispose(); p.g.material.dispose(); }
    this.items = this.items.filter(p => p.a > 0);
    this.r.render(this.scene, this.cam);
  }
}
