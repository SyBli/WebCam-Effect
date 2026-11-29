// Halaman kamera: menghubungkan kamera, gesture, efek, perekaman & penyimpanan.
import { Camera } from './camera.js';
import { Vision, classify, Stabilizer, MOBILE } from './gesture.js';
import { Effects, NAMES } from './effects.js';
import { saveVideo, getLatest, getSettings, setSettings, persist } from './storage.js';

const $ = id => document.getElementById(id);
let h3d = null, lastHeart = 0; const spawns = [];
import('./hearts3d.js').then(m => { h3d = new m.Hearts3D(); }).catch(e => console.warn('Hati 3D (WebGL/Three.js) tidak tersedia', e));
// Maksimal 6 hati per 5 detik, jeda minimal 600 ms antar hati.
function tryHeart(x, y, now) {
  while (spawns.length && now - spawns[0] > 5000) spawns.shift();
  if (!h3d || spawns.length >= 6 || now - (spawns[spawns.length - 1] || 0) < 600) return;
  spawns.push(now); h3d.spawn(x, y);
}
const video = $('cam'), canvas = $('out'), ctx = canvas.getContext('2d');
const cam = new Camera(video, getSettings().facing || 'user'), fx = new Effects(), vision = new Vision(), stab = new Stabilizer();
let lastC = { type: null }; // hasil klasifikasi terakhir (di HP deteksi tangan tiap 2 frame)
let ready = false, loading = false, frame = 0, rec = null, chunks = [], t0 = 0, timer = null, center = null;
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const status = (t, ok = true) => { $('status').textContent = t; $('dot').style.background = ok ? '#22c55e' : '#f59e0b'; };

async function loadThumb() {
  const r = await getLatest().catch(() => null);
  $('thumb').hidden = !r; if (r) $('thumbImg').src = r.thumb;
}

async function toggleCamera() {
  if (cam.on) { if (rec) stopRec(); cam.stop(); $('idle').hidden = false; $('camLabel').textContent = 'Aktifkan'; status('Kamera mati', false); return; }
  if (!navigator.mediaDevices?.getUserMedia) return alert('Browser tidak mendukung kamera. Gunakan HTTPS atau localhost.');
  try { await cam.start(); } catch (e) { return alert('Kamera tidak bisa diakses: ' + e.message); }
  $('idle').hidden = true; $('camLabel').textContent = 'Matikan';
  if (!ready && !loading) {
    loading = true; status('Memuat AI…', false);
    try { await vision.init(); ready = true; status(vision.seg ? 'Camera' : 'Camera (tanpa segmentasi)'); }
    catch (e) { status('AI gagal dimuat', false); console.error(e); }
    loading = false;
  } else status('Camera');
  requestAnimationFrame(loop);
}

function loop() {
  if (!cam.on) return;
  requestAnimationFrame(loop);
  if (video.readyState < 2) return;
  const vw = video.videoWidth, vh = video.videoHeight, k = Math.min(1, (MOBILE ? 640 : 960) / Math.max(vw, vh));
  const w = Math.round(vw * k), h = Math.round(vh * k);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; fx.resize(w, h); }
  const now = performance.now();
  if (ready) {
    if (!MOBILE || frame % 2 === 0) lastC = classify(vision.detect(video, now));
    const c = lastC;
    if (c.center) center = c.center;
    if (c.type === 'heart') lastHeart = now;
    const ev = stab.update(c.type, now);
    if (ev === 'heart') {
      if (fx.mode) { fx.setMode(null); status('Camera'); } // love menghentikan efek latar yang sedang berjalan
      if (center) tryHeart((cam.mirror ? 1 - center.x : center.x) * w, center.y * h, now);
    }
    else if (ev && now - lastHeart > 1200) { fx.setMode(ev); status(NAMES[ev]); }  // abaikan perubahan mode tepat setelah gesture hati
    if (frame++ % (MOBILE ? 3 : 2) === 0 && (fx.mode === 'fireworks' || fx.mode === 'aurora')) vision.segment(video, now + .5); // segmentasi tiap 2 frame
  }
  fx.render(ctx, video, vision, cam.mirror, now);
  if (h3d && h3d.count) { h3d.render(w, h); ctx.drawImage(h3d.canvas, 0, 0, w, h); } // hati 3D di depan pengguna
}

// ---------- Perekaman (merekam canvas hasil compositing) ----------
// Coba beberapa format satu per satu (MP4 lebih dulu, lalu WebM, lalu default browser) sampai ada yang bisa dibuat.
const MIMES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', ''];
function makeRecorder(stream) {
  let err = new Error('MediaRecorder tidak tersedia');
  if (typeof MediaRecorder === 'undefined') throw err;
  for (const m of MIMES) {
    if (m && !MediaRecorder.isTypeSupported(m)) continue;
    for (const extra of [{ videoBitsPerSecond: MOBILE ? 2.5e6 : 4e6 }, {}]) {
      try { return new MediaRecorder(stream, { ...(m ? { mimeType: m } : {}), ...extra }); } catch (e) { err = e; }
    }
  }
  throw err;
}
function startRec() {
  const s = canvas.captureStream(30); if (cam.audioTrack) s.addTrack(cam.audioTrack);
  try { rec = makeRecorder(s); }
  catch (e1) {
    try { rec = makeRecorder(new MediaStream(s.getVideoTracks())); } // ulangi tanpa audio
    catch (e2) { return alert('Perekaman tidak didukung browser ini. (' + (e2.name || 'Error') + ': ' + (e2.message || '') + ')\nCoba buka di Google Chrome.'); }
  }
  chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.onstop = finish;
  rec.start(1000); t0 = Date.now();
  $('rec').hidden = false; $('recBtn').classList.add('on'); $('flip').disabled = true;
  timer = setInterval(() => $('recTime').textContent = fmt((Date.now() - t0) / 1000), 250);
}
const stopRec = () => rec?.state === 'recording' && rec.stop();

async function finish() {
  clearInterval(timer); $('rec').hidden = true; $('recBtn').classList.remove('on'); $('flip').disabled = false; $('recTime').textContent = '00:00';
  const duration = (Date.now() - t0) / 1000, tc = document.createElement('canvas'); tc.width = 270; tc.height = Math.round(270 * canvas.height / canvas.width);
  tc.getContext('2d').drawImage(canvas, 0, 0, tc.width, tc.height);
  const now = Date.now(), blob = new Blob(chunks, { type: (rec.mimeType || 'video/webm').split(';')[0] });
  try {
    await saveVideo({ id: 'v' + now, name: 'EFFECT STUDIO ' + new Date(now).toLocaleString('id-ID'), date: now, duration, blob, thumb: tc.toDataURL('image/jpeg', .7) });
    loadThumb();
  } catch (e) { alert('Gagal menyimpan video (penyimpanan penuh?). Hapus video lama di galeri lalu coba lagi.'); console.error(e); }
}

$('camBtn').onclick = toggleCamera; $('startBtn').onclick = toggleCamera;
$('recBtn').onclick = () => { if (!cam.on) return alert('Aktifkan kamera dulu.'); rec?.state === 'recording' ? stopRec() : startRec(); };
$('flip').onclick = async () => { if (!cam.on) return; await cam.flip(); setSettings({ facing: cam.facing }); };
$('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen?.();
$('thumb').onclick = () => location.href = 'gallery.html';
$('galBtn').onclick = () => location.href = 'gallery.html';
addEventListener('pagehide', () => { stopRec(); cam.stop(); }); // hentikan kamera saat meninggalkan halaman
persist(); loadThumb();
