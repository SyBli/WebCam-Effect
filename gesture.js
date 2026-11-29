// MediaPipe: Hand Landmarker (gesture) + Image Segmenter (person segmentation) + klasifikasi & stabilisasi.
import { FilesetResolver, HandLandmarker, ImageSegmenter }
  from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm';
const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const HAND = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SEG = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

export const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

export class Vision {
  async init() {
    this.fs = await FilesetResolver.forVisionTasks(WASM);
    this.mask = document.createElement('canvas'); // mask orang (alpha) -> dipakai effects.js
    Object.assign(this, { hasMask: false, fb: false, healing: false, swapped: false, score: 0, invert: false, bad: 0, segMs: 0, handMs: 0 });
    for (const delegate of ['GPU', 'CPU']) {
      try {
        this.hands = await HandLandmarker.createFromOptions(this.fs, { baseOptions: { modelAssetPath: HAND, delegate }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .6, minTrackingConfidence: .6 });
        this.handDelegate = delegate; break;
      } catch (e) { console.warn('Hand Landmarker', delegate, e); }
    }
    if (!this.hands) throw new Error('Hand Landmarker gagal dimuat');
    await this.makeSeg(MOBILE ? ['CPU', 'GPU'] : ['GPU', 'CPU']);
  }
  async makeSeg(order) {
    this.seg = null;
    for (const delegate of order) {
      try {
        this.seg = await ImageSegmenter.createFromOptions(this.fs, { baseOptions: { modelAssetPath: SEG, delegate }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false });
        this.segDelegate = delegate; return;
      } catch (e) { console.warn('Image Segmenter', delegate, e); }
    }
  }
  // Jika mask rusak (kosong/penuh) di delegate pertama, coba delegate lain; jika tetap rusak -> mask sederhana.
  async heal() {
    if (this.healing || this.fb) return;
    this.healing = true; this.hasMask = false; this.bad = 0;
    try { this.seg?.close(); } catch {}
    if (!this.swapped) { this.swapped = true; await this.makeSeg(this.segDelegate === 'CPU' ? ['GPU'] : ['CPU']); this.healing = false; }
    else { this.healing = false; this.useFallback(); }
  }
  // Mask cadangan: siluet kepala + badan di tengah frame (kasar, tetapi efek tidak pernah menutupi wajah).
  useFallback() {
    if (this.fb) return;
    try { this.seg?.close(); } catch {}
    this.seg = null; this.fb = true; this.hasMask = true;
    const c = this.mask; c.width = c.height = 256; const x = c.getContext('2d'); x.clearRect(0, 0, 256, 256);
    x.filter = 'blur(8px)'; x.fillStyle = '#fff';
    x.beginPath(); x.ellipse(128, 95, 44, 56, 0, 0, 6.283); x.fill();
    x.beginPath(); x.moveTo(20, 256); x.quadraticCurveTo(30, 150, 128, 142); x.quadraticCurveTo(226, 150, 236, 256); x.fill();
  }
  detect(video, ts) {
    const t = performance.now(), l = this.hands.detectForVideo(video, ts).landmarks;
    this.handMs = this.handMs * .8 + (performance.now() - t) * .2; return l;
  }
  segment(video, ts) {
    if (!this.seg || this.fb || this.healing) return;
    const t = performance.now();
    try {
      // Segmentasi pada versi KECIL frame (sisi terpanjang 256px): jauh lebih cepat -> bisa dijalankan tiap frame,
      // sehingga mask sejajar dengan orang (tidak tertinggal) dan loop pengolahan mask ringan.
      const vw = video.videoWidth, vh = video.videoHeight, L = 256, sw = vw >= vh ? L : Math.round(L * vw / vh), sh = vw >= vh ? Math.round(L * vh / vw) : L;
      if (!this.small) { this.small = document.createElement('canvas'); this.sctx = this.small.getContext('2d'); }
      if (this.small.width !== sw || this.small.height !== sh) { this.small.width = sw; this.small.height = sh; }
      this.sctx.drawImage(video, 0, 0, sw, sh);
      this.seg.segmentForVideo(this.small, ts, r => {
        const m = r.confidenceMasks?.[0]; if (!m) return;
        const { width: w, height: h } = m, d = m.getAsFloat32Array();
        // Orientasi mask berbeda antar model/perangkat: kalibrasi TERUS-MENERUS (skor meluruh).
        const mean = (x0, x1, y0, y1) => { let t = 0, n = 0; for (let y = y0 * h | 0; y < y1 * h; y++) for (let x = x0 * w | 0; x < x1 * w; x += 2) { t += d[y * w + x]; n++; } return t / n; };
        const cm = mean(.38, .62, .45, .75), ed = (mean(.02, .12, .05, .3) + mean(.88, .98, .05, .3)) / 2;
        if (Math.abs(cm - ed) > .15) { this.score = this.score * .97 + (cm - ed); this.invert = this.score < 0; }
        if (this.mask.width !== w) { this.mask.width = w; this.mask.height = h; }
        const cx = this.mask.getContext('2d'), img = (this.img && this.img.width === w && this.img.height === h) ? this.img : (this.img = cx.createImageData(w, h));
        let mx = 0, mn = 1;
        for (let i = 0; i < d.length; i++) { const v = d[i]; if (v > mx) mx = v; if (v < mn) mn = v; const q = ((this.invert ? 1 - v : v) - .2) * 2.5; img.data[i * 4 + 3] = q <= 0 ? 0 : q >= 1 ? 255 : q * 255; } // tepi lebih tegas & sedikit melebar
        this.bad = (mx < .05 || mn > .95) ? this.bad + 1 : 0;   // mask kosong/penuh = rusak
        cx.putImageData(img, 0, 0); this.hasMask = true;
      });
    } catch (e) { console.warn('segment', e); this.bad += 4; }
    this.segMs = this.segMs * .8 + (performance.now() - t) * .2;
    if (this.bad >= 8) this.heal();
  }
}

// ---------- Klasifikasi gesture (koordinat landmark ternormalisasi, y ke bawah) ----------
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const FING = [[8, 6], [12, 10], [16, 14], [20, 18]]; // [tip, pip]
const ext = (l, [t, p]) => d(l[t], l[0]) > d(l[p], l[0]) * 1.15;
const cur = (l, [t, p]) => d(l[t], l[0]) < d(l[p], l[0]) * 1.05;
const size = l => d(l[0], l[9]);
const thumbUp = l => FING.every(f => cur(l, f)) && l[4].y < l[3].y && l[3].y < l[2].y &&
  (l[2].y - l[4].y) > size(l) * .5 && Math.abs(l[4].x - l[2].x) < (l[2].y - l[4].y);
const rock = l => ext(l, FING[0]) && ext(l, FING[3]) && cur(l, FING[1]) && cur(l, FING[2]);
const pointDown = l => ext(l, FING[0]) && cur(l, FING[1]) && cur(l, FING[2]) && cur(l, FING[3]) &&
  l[8].y - l[0].y > size(l) * .6 && Math.abs(l[8].x - l[0].x) < Math.abs(l[8].y - l[0].y);

export function classify(hs) {
  if (hs.length === 2) {
    const [a, b] = hs, s = (size(a) + size(b)) / 2;
    // Hati: ujung jempol kiri-kanan bertemu DAN ujung telunjuk kiri-kanan bertemu.
    if (d(a[4], b[4]) < s * .9 && d(a[8], b[8]) < s * .9 && d(a[4], a[8]) > s * .15) {
      const pts = [a[4], b[4], a[8], b[8]];
      return { type: 'heart', center: { x: pts.reduce((o, p) => o + p.x, 0) / 4, y: pts.reduce((o, p) => o + p.y, 0) / 4 } };
    }
    if (thumbUp(a) && thumbUp(b)) return { type: 'fireworks' };
    if (rock(a) && rock(b)) return { type: 'aurora' };
  }
  if (hs.length === 1 && pointDown(hs[0])) return { type: 'storm' }; // hanya SATU tangan, agar bentuk hati tidak terbaca storm
  return { type: null };
}

// Stabilisasi: gesture harus konsisten N frame, ada cooldown ganti mode, hati punya cooldown sendiri.
export class Stabilizer {
  constructor(frames = 6, cool = 1000, heartCool = 0) { Object.assign(this, { frames, cool, heartCool, cand: null, miss: 0, n: 0, fired: false, last: 0, lastHeart: 0 }); }
  update(type, now) {
    if (type === null && this.cand && this.miss < 3) { this.miss++; type = this.cand; } else this.miss = 0; // toleransi putus 3 frame
    if (type !== this.cand) { this.cand = type; this.n = 0; this.fired = false; }
    this.n++;
    if (!type || this.n < this.frames) return null;
    if (type === 'heart') { if (now - this.lastHeart < this.heartCool) return null; this.lastHeart = now; return type; }
    if (this.fired || now - this.last < this.cool) return null;
    this.fired = true; this.last = now; return type;
  }
}
