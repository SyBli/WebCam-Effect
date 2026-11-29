// Pemutar video: play/pause, timeline, durasi, volume, layar penuh, unduh, hapus permanen.
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export function openPlayer(rec, { onClose, onDelete }) {
  const root = document.getElementById('player'), url = URL.createObjectURL(rec.blob), ext = rec.blob.type.includes('mp4') ? 'mp4' : 'webm';
  root.innerHTML = `<div class="card pl"><div class="plTop"><button class="back" id="pBack">‹ Kembali</button></div>
    <div class="plVid" id="pBox"><video id="pV" src="${url}" playsinline></video><button class="bigPlay" id="pBig">▶</button></div>
    <div class="ctl"><span id="pCur">00:00</span><input type="range" id="pSeek" min="0" max="${rec.duration}" step="0.05" value="0"><span>${fmt(rec.duration)}</span>
    <button id="pMute" class="ic">🔊</button><button id="pFull" class="ic">⛶</button></div>
    <div class="acts"><a class="btn blue" id="pDl" download="${rec.name.replace(/[^\w\- ]+/g, '-')}.${ext}" href="${url}">⬇ Unduh</a><button class="btn red" id="pDel">🗑 Hapus Permanen</button></div></div>`;
  root.hidden = false;
  const $ = id => root.querySelector('#' + id), v = $('pV');
  v.onloadedmetadata = () => { if (!isFinite(v.duration)) { v.currentTime = 1e7; v.ontimeupdate = () => { v.ontimeupdate = null; v.currentTime = 0; }; } }; // perbaiki durasi WebM
  const toggle = () => v.paused ? v.play() : v.pause();
  v.onclick = $('pBig').onclick = toggle;
  v.onplay = v.onpause = () => $('pBig').style.display = v.paused ? '' : 'none';
  v.ontimeupdate = () => { $('pCur').textContent = fmt(v.currentTime); $('pSeek').value = v.currentTime; };
  $('pSeek').oninput = e => v.currentTime = +e.target.value;
  $('pMute').onclick = () => { v.muted = !v.muted; $('pMute').textContent = v.muted ? '🔇' : '🔊'; };
  $('pFull').onclick = () => $('pBox').requestFullscreen?.();
  const close = () => { v.pause(); URL.revokeObjectURL(url); root.hidden = true; root.innerHTML = ''; onClose(); };
  $('pBack').onclick = close;
  $('pDel').onclick = async () => {
    if (!confirm('Hapus video ini secara permanen? Tindakan ini tidak bisa dibatalkan.')) return;
    await onDelete(); close();
  };
}
