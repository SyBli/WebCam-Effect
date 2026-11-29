// IndexedDB: video Blob + thumbnail + identitas. LocalStorage: metadata ringan & pengaturan.
const DB = 'effect-studio', STORE = 'videos';
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function run(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const rq = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); res(rq && rq.result); };
    t.onerror = t.onabort = () => { db.close(); rej(t.error); }; // termasuk QuotaExceededError
  });
}
const meta = () => JSON.parse(localStorage.getItem('es-meta') || '[]');

export async function saveVideo(rec) {
  await run('readwrite', s => s.put(rec));
  const m = meta().filter(x => x.id !== rec.id);
  m.unshift({ id: rec.id, name: rec.name, date: rec.date, duration: rec.duration });
  localStorage.setItem('es-meta', JSON.stringify(m));
}
export async function getAll() {
  const all = await run('readonly', s => s.getAll());
  return (all || []).sort((a, b) => b.date - a.date); // terbaru di atas
}
export async function getLatest() { return (await getAll())[0] || null; }
export async function remove(id) {
  await run('readwrite', s => s.delete(id)); // hapus video + thumbnail (satu record)
  localStorage.setItem('es-meta', JSON.stringify(meta().filter(x => x.id !== id)));
}
export const getSettings = () => JSON.parse(localStorage.getItem('es-settings') || '{}');
export const setSettings = o => localStorage.setItem('es-settings', JSON.stringify({ ...getSettings(), ...o }));
export const persist = () => navigator.storage?.persist?.();
