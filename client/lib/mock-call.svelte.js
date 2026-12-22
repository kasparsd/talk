import { chime } from './sounds.js';
// A made-up call for trying the screen with many people: /?mock=1…8. Has the public side of
// Call that the call screen uses, but no server, microphone or camera.
import { load } from './settings.js';

export const MOST = 8; // people, you included

const NAMES = ['Bērtiņš', 'Šarlote Eglīte-Ozola', 'Ņikita', 'Elīza', 'Kristaps Ozoliņš', 'Zane', 'Ģirts', 'Lote'];

/** A moving picture drawn on a canvas, as a video track. */
function camera(hue) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
  const pen = canvas.getContext('2d');
  let step = hue;
  const draw = () => {
    step++;
    pen.fillStyle = `hsl(${hue} 45% 30%)`;
    pen.fillRect(0, 0, 320, 240);
    pen.fillStyle = `hsl(${hue} 70% 75%)`;
    pen.beginPath();
    pen.arc(160 + 20 * Math.sin(step / 8), 100, 45, 0, 7);
    pen.ellipse(160, 240, 90, 80, 0, 0, 7);
    pen.fill();
  };
  draw();
  const timer = setInterval(draw, 100);
  const track = canvas.captureStream().getVideoTracks()[0];
  const stop = track.stop.bind(track);
  track.stop = () => {
    clearInterval(timer);
    stop();
  };
  return track;
}

export class MockCall {
  mock = true;
  status = 'connected';
  room = 'minecraft';
  password = 'mock';
  selfId = 'self';
  hasMic = true;
  micTrack = null;
  micBusy = false;
  camBusy = false;
  micProblem = '';
  camProblem = '';
  needsTap = false;
  canShare = true;
  screenBusy = false;
  screenProblem = '';
  shareStoppedBy = '';

  name = $state(load('name') || 'Anna');
  face = $state(0);
  echoMuted = false;
  mutedBy = $state('');
  peers = $state([]);
  peerEvent = $state.raw(null);
  speakerId = $state(null);
  micOn = $state(true);
  camOn = $state(false);
  camTrack = $state.raw(null);
  screenTrack = $state.raw(null);

  #added = 0;
  #turn = 0;
  #timer;

  constructor(people) {
    for (let i = 1; i < people; i++) this.add(false);
    this.#talk();
    this.#timer = setInterval(() => this.#talk(), 4000);
  }

  add(aloud = true) {
    if (this.peers.length >= MOST - 1) return;
    if (aloud) chime('join');
    const i = this.#added++;
    if (aloud) this.peerEvent = { key: 'peerJoined', name: NAMES[i % NAMES.length] };
    this.peers.push({
      id: `peer${i}`,
      name: NAMES[i % NAMES.length],
      muted: i % 3 === 2,
      level: 0,
      audio: null,
      video: i % 4 === 0 ? camera((i * 67) % 360) : null,
      videoPaused: false,
      screen: null,
    });
  }

  remove() {
    const peer = this.peers.pop();
    if (peer) chime('leave');
    if (peer) this.peerEvent = { key: 'peerLeft', name: peer.name };
    peer?.video?.stop();
    peer?.screen?.stop();
  }

  /** Makes the first other person share a screen, or stop. */
  peerShare() {
    const peer = this.peers[0];
    if (!peer) return;
    if (peer.screen) return this.stopShare(peer.id);
    this.toggleScreen(false);
    peer.screen = camera(130);
  }

  stopShare(id) {
    const peer = this.peers.find((p) => p.id === id);
    peer?.screen?.stop();
    if (peer) peer.screen = null;
  }

  /** One share at a time, as in a real room. */
  toggleScreen(start = !this.screenTrack) {
    this.screenTrack?.stop();
    this.screenTrack = null;
    if (!start) return;
    for (const peer of this.peers) this.stopShare(peer.id);
    this.screenTrack = camera(30);
  }

  #talk() {
    const talkers = this.peers.filter((peer) => !peer.muted);
    this.speakerId = talkers.length ? talkers[this.#turn++ % talkers.length].id : null;
  }

  watchLevels() {
    const timer = setInterval(() => {
      for (const peer of this.peers) peer.level = peer.id === this.speakerId ? Math.floor(Math.random() * 5) : 0;
    }, 150);
    return () => clearInterval(timer);
  }

  mutePeer(id) {
    const peer = this.peers.find((p) => p.id === id);
    if (peer) peer.muted = true;
  }

  async rename(name, face) {
    this.name = name;
    this.face = face;
  }

  fakeMute() {
    this.micOn = false;
    this.mutedBy = this.peers[0]?.name ?? '';
  }

  toggleMic() {
    this.micOn = !this.micOn;
    this.mutedBy = '';
  }

  toggleCam() {
    this.camOn = !this.camOn;
    this.camTrack?.stop();
    this.camTrack = this.camOn ? camera(200) : null;
  }

  /** Stops the drawing. */
  stop() {
    clearInterval(this.#timer);
    this.camTrack?.stop();
    this.screenTrack?.stop();
    for (const peer of this.peers) {
      peer.video?.stop();
      peer.screen?.stop();
    }
  }

  leave() {
    location.assign('/');
  }
}
