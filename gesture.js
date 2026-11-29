// MediaPipe: Hand Landmarker (gesture) + Image Segmenter (person segmentation) + klasifikasi & stabilisasi.
import { FilesetResolver, HandLandmarker, ImageSegmenter }
  from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm';
const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const HAND = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SEG = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

export const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

export class Vision {
  async init() {
    const fs = await FilesetResolver.forVisionTasks(WASM);
    const mk = async (cls, path, extra, order = ['GPU', 'CPU']) => {
      for (const delegate of order) {
        try { return await cls.createFromOptions(fs, { baseOptions: { modelAssetPath: path, delegate }, runningMode: 'VIDEO', ...extra }); }
        catch (e) { console.warn(cls.name, delegate, e); }
      }
      return null;
    };
    this.hands = await mk(HandLandmarker, HAND, { numHands: 2, minHandDetectionConfidence: .6, minTrackingConfidence: .6 });
    this.seg = await mk(ImageSegmenter, SEG, { outputConfidenceMasks: true, outputCategoryMask: false }, MOBILE ? ['CPU', 'GPU'] : ['GPU', 'CPU']); // di HP, delegate GPU segmentasi sering bermasalah
    this.mask = document.createElement('canvas'); // mask orang (alpha) -> dipakai effects.js
    this.hasMask = false; this.score = 0; this.frames = 0; this.invert = false;
    if (!this.hands) throw new Error('Hand Landmarker gagal dimuat');
  }
  detect(video, ts) { return this.hands.detectForVideo(video, ts).landmarks; }
  segment(video, ts) {
    if (!this.seg) return;
    this.seg.segmentForVideo(video, ts, r => {
      const m = r.confidenceMasks?.[0]; if (!m) return;
      const { width: w, height: h } = m, d = m.getAsFloat32Array();
      // Orientasi mask berbeda antar model/perangkat: kalibrasi TERUS-MENERUS (skor meluruh) sehingga bisa mengoreksi diri.
      // Bandingkan area tengah badan (harusnya orang) dengan sudut atas kiri/kanan (harusnya latar).
      const mean = (x0, x1, y0, y1) => { let t = 0, n = 0; for (let y = y0 * h | 0; y < y1 * h; y++) for (let x = x0 * w | 0; x < x1 * w; x += 2) { t += d[y * w + x]; n++; } return t / n; };
      const cm = mean(.38, .62, .45, .75), ed = (mean(.02, .12, .05, .3) + mean(.88, .98, .05, .3)) / 2;
      if (Math.abs(cm - ed) > .15) { this.score = this.score * .97 + (cm - ed); this.invert = this.score < 0; }
      if (this.mask.width !== w) { this.mask.width = w; this.mask.height = h; }
      const cx = this.mask.getContext('2d'), img = (this.img && this.img.width === w && this.img.height === h) ? this.img : (this.img = cx.createImageData(w, h));
      for (let i = 0; i < d.length; i++) { const p = this.invert ? 1 - d[i] : d[i]; img.data[i * 4 + 3] = p * 255; }
      cx.putImageData(img, 0, 0); this.hasMask = true;
    });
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
