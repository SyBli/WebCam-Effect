// Compositing: video -> efek latar -> orang (mask) -> (hati 3D digambar di script.js).
const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const R = (a, b) => a + Math.random() * (b - a);
const PAL = ['#c04bff', '#ff6fb5', '#ffd36b', '#ffffff', '#6fffd0', '#ff5c5c', '#7aa8ff'];
export const NAMES = { fireworks: 'Fireworks', aurora: 'Aurora Concert', storm: 'Thunderstorm' };
const COLORS = [0, 125, 210, 285]; // merah, hijau, biru, ungu

export class Effects {
  constructor() {
    this.mode = null; this.parts = []; this.drops = []; this.clouds = []; this.flash = 0; this.nextBang = 0; this.hue = 0;
    this.fx = document.createElement('canvas'); this.person = document.createElement('canvas');
  }
  resize(w, h) { for (const c of [this.fx, this.person]) { c.width = w; c.height = h; } }
  setMode(m) {
    if (m === this.mode) return;
    this.mode = m; this.t0 = null; this.parts = []; this.flash = 0;
    this.fx.getContext('2d').clearRect(0, 0, this.fx.width, this.fx.height);
    if (m === 'storm') this.initStorm();
  }
  // ---- Fireworks ----
  bang(w, h) {
    const x = R(.12, .88) * w, y = R(.08, .5) * h, s = h / 700, n = (MOBILE ? 45 : 80) + R(0, MOBILE ? 25 : 60) | 0, c = [PAL[Math.random() * PAL.length | 0], PAL[Math.random() * PAL.length | 0]];
    for (let i = 0; i < n; i++) {
      const a = R(0, 6.283), v = R(.5, 1) * R(2, 6.5) * s * (Math.random() < .3 ? .5 : 1);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, dec: R(.008, .016), c: c[i % 2], r: R(1, 2.4) * s * 1.4 });
    }
    this.glow = { x, y, a: 1, c: c[0] };
  }
  drawFireworks(ctx, w, h, t) {
    const f = this.fx.getContext('2d'), s = h / 700;
    f.globalCompositeOperation = 'destination-out'; f.fillStyle = 'rgba(0,0,0,.16)'; f.fillRect(0, 0, w, h);
    f.globalCompositeOperation = 'lighter';
    if (t > this.nextBang) { this.bang(w, h); this.nextBang = t + R(350, 1100); }
    for (const p of this.parts) {
      p.x += p.vx; p.y += p.vy; p.vx *= .985; p.vy = p.vy * .985 + .045 * s; p.life -= p.dec;
      f.globalAlpha = Math.max(p.life, 0); f.fillStyle = p.c; f.fillRect(p.x, p.y, p.r, p.r);
    }
    this.parts = this.parts.filter(p => p.life > 0);
    if (this.glow && this.glow.a > 0) {
      const g = this.glow, gr = f.createRadialGradient(g.x, g.y, 0, g.x, g.y, 120 * s);
      gr.addColorStop(0, g.c); gr.addColorStop(1, 'transparent'); f.globalAlpha = g.a * .5; f.fillStyle = gr; f.fillRect(g.x - 120 * s, g.y - 120 * s, 240 * s, 240 * s); g.a -= .08;
    }
    f.globalAlpha = 1; f.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0,0,12,.55)'; ctx.fillRect(0, 0, w, h); ctx.drawImage(this.fx, 0, 0);
  }
  // ---- Aurora concert: 3 laser menyapu kanan->kiri sementara 1 laser menyapu kiri->kanan (lalu berbalik); warna ganti di tiap ujung ----
  drawAurora(ctx, w, h, t) {
    const s = h / 700;
    if (this.t0 == null) this.t0 = t;
    const c = (t - this.t0) / 4500, k = c | 0, f = c - k, e = .5 - .5 * Math.cos(Math.PI * f);
    const u = k % 2 === 0 ? e : 1 - e;                                   // 0 = kanan, 1 = kiri
    const cur = COLORS[k % 4], prev = COLORS[(k + 3) % 4], diff = ((cur - prev + 540) % 360) - 180;
    const hue = this.hue = k ? (prev + diff * Math.min(1, f / .15) + 360) % 360 : cur; // ganti warna cepat setelah sampai ujung
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `hsla(${hue},90%,30%,.14)`; ctx.fillRect(0, 0, w, h);                    // warna ruangan (tipis)
    const fog = ctx.createRadialGradient(w / 2, h * .85, 0, w / 2, h * .85, h * .75);
    fog.addColorStop(0, `hsla(${hue},100%,50%,.26)`); fog.addColorStop(1, 'transparent'); ctx.fillStyle = fog; ctx.fillRect(0, 0, w, h);
    const L = Math.hypot(w, h) * 1.3, a0 = -.25, a1 = -Math.PI + .25, ang = v => a0 + (a1 - a0) * Math.min(1, Math.max(0, v));
    const cx = w * .5, cy = h * .52;                                   // pusat cahaya bola di belakang leher
    const beams = [];
    for (let j = 0; j < 3; j++) beams.push({ ox: cx, oy: cy, a: ang(u + (j - 1) * .04) + (j - 1) * .17, da: .065 }); // 3 lembaran: kanan -> kiri
    beams.push({ ox: cx, oy: cy, a: ang(1 - u), da: .08 });                                                                           // 1 lembaran lebar: kiri -> kanan
    for (const b of beams) {
      const { ox, oy, a, da } = b;
      const x1 = ox + Math.cos(a - da) * L, y1 = oy + Math.sin(a - da) * L, x2 = ox + Math.cos(a + da) * L, y2 = oy + Math.sin(a + da) * L;
      const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(a) * L * .8, oy + Math.sin(a) * L * .8);
      g.addColorStop(0, `hsla(${hue},100%,55%,.34)`); g.addColorStop(.6, `hsla(${hue},100%,52%,.26)`); g.addColorStop(1, `hsla(${hue},100%,50%,.08)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.fill(); // isi warna sama yang menutupi
      for (const [lw, al, l] of [[8 * s, .15, 55], [2.2 * s, 1, 72]]) {                                              // glow + tepi tipis & tegas
        ctx.strokeStyle = `hsla(${hue},100%,${l}%,${al})`; ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ox, oy); ctx.lineTo(x2, y2); ctx.stroke();
      }
    }
    const R0 = h * .16, orb = ctx.createRadialGradient(cx, cy, 0, cx, cy, R0);                  // bola cahaya + sinar radial
    orb.addColorStop(0, 'rgba(255,255,255,.95)'); orb.addColorStop(.25, `hsla(${hue},100%,70%,.7)`); orb.addColorStop(1, 'transparent');
    ctx.fillStyle = orb; ctx.fillRect(cx - R0, cy - R0, R0 * 2, R0 * 2);
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8 + t * .0003, l = h * (.14 + .08 * Math.sin(t * .002 + i * 1.7));
      ctx.strokeStyle = `hsla(${hue},100%,75%,.35)`; ctx.lineWidth = 2 * s;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // ---- Thunderstorm: awan tebal di atas, hujan menimpa wajah (semua di depan, latar tidak digelapkan) ----
  initStorm() {
    this.clouds = Array.from({ length: 16 }, (_, i) => ({ x: i / 15 * 1.2 - .1, y: R(0, .07), r: R(.14, .24), v: R(.00001, .00004) }));
    this.drops = Array.from({ length: 170 }, () => ({ x: R(-.05, 1.05), y: R(.12, 1), z: R(.4, 1), len: R(.1, .3) }));
  }
  drawStorm(ctx, w, h) {
    const s = h / 700;
    ctx.fillStyle = 'rgba(10,14,28,.18)'; ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (const p of this.drops) {                                                                // hujan: garis panjang transparan
      p.y += .008 + p.z * .02; if (p.y - p.len > 1) { p.y = .12; p.x = R(-.05, 1.05); }
      ctx.strokeStyle = `rgba(215,222,235,${.15 + p.z * .35})`; ctx.lineWidth = p.z * 3.5 * s;
      ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(p.x * w + 4 * p.z * s, (p.y - p.len) * h); ctx.stroke();
    }
    for (const pass of [0, 1]) for (const c of this.clouds) {                                    // awan berlapis
      c.x += c.v; if (c.x > 1.15) c.x = -.15;
      for (let j = 0; j < 4; j++) {
        const x = (c.x + (j - 1.5) * c.r * .45) * w, y = (c.y + pass * .03 + (j % 2) * .02) * h, r = c.r * w * (.7 + (j % 3) * .15);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r), v = pass ? 215 : 150;
        g.addColorStop(0, `rgba(${v},${v},${v + 8},.85)`); g.addColorStop(1, `rgba(${v - 50},${v - 50},${v - 40},0)`);
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    if (Math.random() < .004) this.flash = 1;
    if (this.flash > 0) { ctx.fillStyle = `rgba(215,225,255,${this.flash * .3})`; ctx.fillRect(0, 0, w, h); this.flash -= .08; }
  }
  // ---- Render utama ----
  render(ctx, video, vision, mirror, t) {
    const w = ctx.canvas.width, h = ctx.canvas.height, s = h / 700;
    const flip = c => { if (mirror) { c.translate(w, 0); c.scale(-1, 1); } };
    ctx.save(); flip(ctx); ctx.drawImage(video, 0, 0, w, h); ctx.restore();
    if (this.mode === 'storm') return this.drawStorm(ctx, w, h);
    if (!this.mode) return;
    this.mode === 'fireworks' ? this.drawFireworks(ctx, w, h, t) : this.drawAurora(ctx, w, h, t);
    if (!vision.hasMask) return;                                                                 // orang kembali ke depan efek
    const p = this.person.getContext('2d'); p.clearRect(0, 0, w, h); p.save(); flip(p);
    p.drawImage(video, 0, 0, w, h); p.globalCompositeOperation = 'destination-in'; p.drawImage(vision.mask, 0, 0, w, h); p.restore();
    if (this.mode === 'aurora' && !MOBILE) { ctx.shadowColor = `hsl(${this.hue},100%,55%)`; ctx.shadowBlur = 16 * s; } // cahaya di tepi tubuh
    ctx.drawImage(this.person, 0, 0); ctx.shadowBlur = 0;
  }
}
