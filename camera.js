// Pengelola stream kamera (depan/belakang) + audio mikrofon bila diizinkan.
const M = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent); // resolusi lebih kecil di HP agar ringan
export class Camera {
  constructor(video, facing = 'user') { this.v = video; this.facing = facing; this.stream = null; }
  async start() {
    this.stop();
    const base = { video: { facingMode: this.facing, width: { ideal: M ? 480 : 720 }, height: { ideal: M ? 854 : 1280 }, frameRate: { ideal: 30 } } };
    try { this.stream = await navigator.mediaDevices.getUserMedia({ ...base, audio: true }); }
    catch { this.stream = await navigator.mediaDevices.getUserMedia(base); } // tanpa audio jika ditolak
    this.v.srcObject = this.stream;
    await this.v.play();
  }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.v.srcObject = null; }
  async flip() { this.facing = this.facing === 'user' ? 'environment' : 'user'; await this.start(); }
  get on() { return !!this.stream; }
  get mirror() { return this.facing === 'user'; }
  get audioTrack() { return this.stream?.getAudioTracks()[0]; }
}
