import { getAll, remove } from './storage.js';
import { openPlayer } from './video-player.js';
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const grid = document.getElementById('grid'), empty = document.getElementById('empty'), view = document.getElementById('gView');
async function render() {
  const list = await getAll().catch(() => []);
  grid.innerHTML = ''; empty.hidden = list.length > 0;
  for (const r of list) {
    const b = document.createElement('button'); b.className = 'tile';
    b.innerHTML = `<img src="${r.thumb}" alt=""><i>▶</i><span>${fmt(r.duration)}</span>`;
    b.onclick = () => { view.hidden = true; openPlayer(r, { onClose: () => { view.hidden = false; }, onDelete: async () => { await remove(r.id); render(); } }); };
    grid.appendChild(b);
  }
}
render();
