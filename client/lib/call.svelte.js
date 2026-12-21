import { Device } from 'mediasoup-client';
import { currentSubscription } from './notifier.svelte.js';

const BACKOFF = [1000, 2000, 4000, 8000];
const REQUEST_TIMEOUT = 10_000;
const ICE_TIMEOUT = 10_000;
const ECHO_PAUSE = 120_000; // after unmuting, how long not to mute for echo again

const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO = { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 24 }, facingMode: 'user' };

class ServerError extends Error {
  constructor(error) {
    super(error?.message ?? 'Server error');
    this.code = error?.code ?? 'internal';
  }
}

/** For requests about a producer or consumer that may already be gone on the server. */
function ignoreRejection(error) {
  if (!(error instanceof ServerError && error.code === 'bad_request')) throw error;
}

/** Errors after which retrying a first join makes no sense: the field to mark and the message's key. */
const JOIN_ERRORS = {
  bad_password: { field: 'password', key: 'wrongJoin' },
  locked_out: { field: 'password', key: 'lockedOut' },
  room_full: { field: 'room', key: 'roomFull' },
  bad_request: { field: 'name', key: 'badJoin' },
};

/** The key of the message for a microphone ('mic') or camera ('cam') that did not start. */
function mediaProblem(error, device) {
  if (!navigator.mediaDevices?.getUserMedia) return 'needHttps';
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return `${device}Denied`;
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return `${device}Missing`;
  return `${device}InUse`;
}

async function getTrack(constraints) {
  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  return stream.getTracks()[0];
}

/**
 * One call. UI state is in the public fields. Everything that belongs to a single
 * connection lives in a "session" object which is thrown away on reconnect; any
 * async continuation checks that its session is still the current one.
 */
export class Call {
  /** 'idle' | 'connecting' | 'connected' | 'reconnecting' */
  status = $state('idle');
  /** Why the last join failed: null, or an entry of JOIN_ERRORS. */
  error = $state.raw(null);
  errorCode = $state('');
  name = $state('');
  room = $state('');
  /** Whether Join call was pressed. Until then this is a listener and no permission is asked. */
  joined = $state(false);
  selfId = $state(null);
  peers = $state([]);
  speakerId = $state(null);
  micOn = $state(true);
  hasMic = $state(false);
  micBusy = $state(false);
  /** The mic was muted here because it was repeating the others. */
  echoMuted = $state(false);
  micProblem = $state('');
  camOn = $state(false);
  camBusy = $state(false);
  camTrack = $state.raw(null);
  camProblem = $state('');
  needsTap = $state(false);

  #password = '';
  #micTrack = null;
  #session = null;
  #epoch = 0; // changes on every join/leave, guards getUserMedia results
  #attempt = 0;
  #retryTimer;
  #joinedOnce = false;
  #entered = false; // the server has accepted a join: later ones are reconnects
  #pushKey = '';
  #wakeLock = null;
  #echoAfter = 0;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.#keepAwake();
    });
  }

  get micTrack() {
    return this.#micTrack;
  }

  get password() {
    return this.#password;
  }

  /** The server's public key for push subscriptions, known once connected. */
  get pushKey() {
    return this.#pushKey;
  }

  /** A request on the current connection. Rejects when there is none. */
  request(method, data) {
    return this.#request(this.#session, method, data);
  }

  /** Opens the room, listening only. */
  join({ name, room, password }) {
    if (this.status !== 'idle') return;
    this.name = name;
    this.room = room;
    this.#password = password;
    this.error = null;
    this.errorCode = '';
    this.micOn = true;
    this.camOn = false;
    this.joined = false;
    this.micProblem = this.camProblem = '';
    this.echoMuted = false;
    this.#echoAfter = 0;
    this.#joinedOnce = this.#entered = false;
    this.#attempt = 0;
    this.#epoch++;
    this.#connect();
    this.#keepAwake();
  }

  /** Rejects when the server has not taken the new name. Reconnects use it from then on. */
  async rename(name) {
    ({ name: this.name } = await this.request('rename', { name }));
  }

  async joinCall() {
    if (this.joined) return;
    this.joined = true;
    await this.#openMic();
    this.#syncMic();
  }

  leave() {
    this.#epoch++;
    clearTimeout(this.#retryTimer);
    this.#dropSession();
    this.#micTrack?.stop();
    this.camTrack?.stop();
    this.#micTrack = this.camTrack = null;
    this.joined = this.hasMic = this.camOn = this.micBusy = this.camBusy = false;
    this.status = 'idle';
    this.#wakeLock?.release().catch(() => {});
    this.#wakeLock = null;
  }

  muteForEcho() {
    if (!this.micOn || !this.#micTrack || this.micBusy || Date.now() < this.#echoAfter) return;
    this.toggleMic();
    this.echoMuted = true;
  }

  async toggleMic() {
    if (this.micBusy) return;
    if (this.echoMuted) {
      this.echoMuted = false;
      this.#echoAfter = Date.now() + ECHO_PAUSE;
    }
    if (!this.#micTrack) {
      this.micOn = true;
      await this.#openMic();
    } else {
      this.micOn = !this.micOn;
      this.#micTrack.enabled = this.micOn;
    }
    this.#syncMic();
  }

  async toggleCam() {
    if (this.camBusy) return;
    this.camProblem = '';
    if (this.camOn) {
      this.camOn = false;
      this.camTrack?.stop();
      this.camTrack = null;
    } else {
      const epoch = this.#epoch;
      this.camBusy = true;
      try {
        const track = await getTrack({ video: VIDEO });
        if (epoch !== this.#epoch) return track.stop();
        track.onended = () => {
          if (this.camTrack !== track) return;
          this.camTrack = null;
          this.camOn = false;
          this.camProblem = 'camStopped';
          this.#syncCam();
        };
        this.camTrack = track;
        this.camOn = true;
      } catch (error) {
        if (epoch !== this.#epoch) return;
        this.camProblem = mediaProblem(error, 'cam');
      } finally {
        if (epoch === this.#epoch) this.camBusy = false;
      }
    }
    this.#syncCam();
  }

  async #openMic() {
    const epoch = this.#epoch;
    this.micBusy = true;
    try {
      const track = await getTrack({ audio: AUDIO });
      if (epoch !== this.#epoch) return track.stop();
      track.enabled = this.micOn;
      track.onended = async () => {
        // Headset unplugged and the like: try whatever microphone is left.
        if (this.#micTrack !== track) return;
        this.#micTrack = null;
        this.hasMic = false;
        await this.#openMic();
        this.#syncMic();
      };
      this.#micTrack = track;
      this.hasMic = true;
      this.micProblem = '';
    } catch (error) {
      if (epoch !== this.#epoch) return;
      this.micProblem = mediaProblem(error, 'mic');
    } finally {
      if (epoch === this.#epoch) this.micBusy = false;
    }
  }

  // Producer changes are queued per source and reconcile the session with the
  // wanted state, so quick button presses and reconnects cannot race.
  #syncMic() {
    this.#enqueue('micQueue', async (s) => {
      const track = this.#micTrack;
      if (s.mic && s.mic.track !== track) await this.#closeProducer(s, 'mic');
      if (!track || s !== this.#session) return;
      s.mic ??= await s.send.produce({
        track,
        stopTracks: false,
        codecOptions: { opusFec: true, opusDtx: true },
        appData: { source: 'mic' },
      });
      if (s !== this.#session) return;
      const on = this.micOn;
      if (on) s.mic.resume();
      else s.mic.pause();
      track.enabled = on;
      const method = on ? 'resumeProducer' : 'pauseProducer';
      await this.#request(s, method, { producerId: s.mic.id }).catch(ignoreRejection);
    });
  }

  #syncCam() {
    this.#enqueue('camQueue', async (s) => {
      const track = this.camTrack;
      if (s.cam && s.cam.track !== track) await this.#closeProducer(s, 'cam');
      if (!track || s.cam || s !== this.#session) return;
      try {
        s.cam = await s.send.produce({
          track,
          stopTracks: false,
          encodings: [{ maxBitrate: 500_000, maxFramerate: 24 }],
          appData: { source: 'cam' },
        });
      } catch (error) {
        if (s !== this.#session || track !== this.camTrack) return;
        track.stop();
        this.camTrack = null;
        this.camOn = false;
        this.camProblem = 'camNotShared';
        throw error;
      }
    });
  }

  #enqueue(queue, task) {
    const s = this.#session;
    if (!s?.ready) return; // #start() syncs once the session is ready
    s[queue] = s[queue]
      .then(() => (s === this.#session ? task(s) : undefined))
      .catch((error) => {
        if (s === this.#session) console.warn(error);
      });
  }

  async #closeProducer(s, source) {
    const producer = s[source];
    s[source] = null;
    producer.close();
    await this.#request(s, 'closeProducer', { producerId: producer.id }).catch(ignoreRejection);
  }

  #connect() {
    this.status = this.#joinedOnce ? 'reconnecting' : 'connecting';
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const s = {
      ws: new WebSocket(url),
      nextId: 1,
      pending: new Map(),
      consumers: new Map(),
      iceTimers: new Map(),
      notifications: Promise.resolve(),
      micQueue: Promise.resolve(),
      camQueue: Promise.resolve(),
      ready: false,
      send: null,
      recv: null,
      mic: null,
      cam: null,
    };
    this.#session = s;
    s.openTimer = setTimeout(() => this.#retry(s), REQUEST_TIMEOUT);
    s.ws.onopen = () => {
      clearTimeout(s.openTimer);
      this.#start(s).catch((error) => this.#fail(s, error));
    };
    s.ws.onclose = () => this.#retry(s);
    s.ws.onmessage = ({ data }) => this.#receive(s, data);
  }

  async #start(s) {
    const pushEndpoint = (await currentSubscription())?.endpoint;
    this.#check(s);
    const joined = await this.#request(s, 'join', {
      password: this.#password,
      room: this.room,
      name: this.name,
      rejoin: this.#entered,
      pushEndpoint,
    });
    this.#entered = true;
    this.#pushKey = joined.pushKey;
    // Assigned before any further await so that later peerJoined/peerLeft apply on top.
    this.selfId = joined.peerId;
    this.peers = joined.peers.map(({ id, name }) => this.#newPeer(id, name));

    const device = new Device();
    await device.load({ routerRtpCapabilities: joined.routerRtpCapabilities });
    this.#check(s);
    for (const direction of ['send', 'recv']) {
      const options = await this.#request(s, 'createTransport', { direction });
      this.#check(s);
      const transport =
        direction === 'send' ? device.createSendTransport(options) : device.createRecvTransport(options);
      s[direction] = transport;
      this.#wire(s, transport);
    }
    await this.#request(s, 'ready', { rtpCapabilities: device.recvRtpCapabilities });
    this.#check(s);
    s.ready = true;
    this.#joinedOnce = true;
    this.#attempt = 0;
    this.status = 'connected';
    this.#syncMic();
    this.#syncCam();
  }

  #wire(s, transport) {
    transport.on('connect', ({ dtlsParameters }, callback, errback) => {
      this.#request(s, 'connectTransport', { transportId: transport.id, dtlsParameters }).then(callback, errback);
    });
    transport.on('produce', ({ kind, rtpParameters, appData }, callback, errback) => {
      const { source } = appData;
      const paused = source === 'mic' && !this.micOn;
      this.#request(s, 'produce', { kind, rtpParameters, source, paused }).then(
        ({ producerId }) => callback({ id: producerId }),
        errback,
      );
    });
    transport.on('connectionstatechange', (state) => {
      if (s !== this.#session) return;
      if (state === 'connected') {
        clearTimeout(s.iceTimers.get(transport));
        s.iceTimers.delete(transport);
      } else if (state === 'failed') {
        this.#restartIce(s, transport);
      }
    });
  }

  async #restartIce(s, transport) {
    if (s.iceTimers.has(transport)) return; // already trying; the timer decides
    s.iceTimers.set(
      transport,
      setTimeout(() => this.#retry(s), ICE_TIMEOUT),
    );
    try {
      const { iceParameters } = await this.#request(s, 'restartIce', { transportId: transport.id });
      this.#check(s);
      await transport.restartIce({ iceParameters });
    } catch {
      this.#retry(s);
    }
  }

  #request(s, method, data = {}) {
    return new Promise((resolve, reject) => {
      if (!s || s !== this.#session || s.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Not connected'));
        return;
      }
      const id = s.nextId++;
      const timer = setTimeout(() => {
        s.pending.delete(id);
        reject(new Error(`${method} timed out`));
        this.#retry(s); // a socket that does not answer is dead
      }, REQUEST_TIMEOUT);
      s.pending.set(id, { resolve, reject, timer });
      s.ws.send(JSON.stringify({ id, method, data }));
    });
  }

  #receive(s, raw) {
    if (s !== this.#session) return;
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (message.method) {
      s.notifications = s.notifications
        .then(() => (s === this.#session ? this.#notify(s, message) : undefined))
        .catch((error) => {
          // A lost notification would leave the picture wrong: start over.
          console.warn(error);
          this.#retry(s);
        });
      return;
    }
    const pending = s.pending.get(message.id);
    if (!pending) return;
    s.pending.delete(message.id);
    clearTimeout(pending.timer);
    if (message.ok) pending.resolve(message.data);
    else pending.reject(new ServerError(message.error));
  }

  async #notify(s, { method, data }) {
    switch (method) {
      case 'peerJoined':
        this.peers = [...this.peers.filter((p) => p.id !== data.id), this.#newPeer(data.id, data.name)];
        break;
      case 'peerRenamed': {
        const peer = this.peers.find((p) => p.id === data.peerId);
        if (peer) peer.name = data.name;
        break;
      }
      case 'peerLeft':
        for (const [id, entry] of s.consumers) {
          if (entry.peerId === data.id) this.#removeConsumer(s, id);
        }
        this.peers = this.peers.filter((p) => p.id !== data.id);
        break;
      case 'newConsumer': {
        const { peerId, consumerId, producerId, kind, source, rtpParameters, paused } = data;
        const consumer = await s.recv.consume({ id: consumerId, producerId, kind, rtpParameters, streamId: peerId });
        if (s !== this.#session) return consumer.close();
        s.consumers.set(consumerId, { consumer, peerId, source });
        const peer = this.peers.find((p) => p.id === peerId);
        if (peer && source === 'mic') {
          peer.audio = consumer.track;
          peer.muted = paused;
        } else if (peer) {
          peer.video = consumer.track;
          peer.videoPaused = paused;
        }
        // The producer may have disappeared just before this arrives.
        await this.#request(s, 'resumeConsumer', { consumerId }).catch(ignoreRejection);
        break;
      }
      case 'consumerClosed':
        this.#removeConsumer(s, data.consumerId);
        break;
      case 'consumerPaused':
      case 'consumerResumed': {
        const entry = s.consumers.get(data.consumerId);
        const peer = entry && this.peers.find((p) => p.id === entry.peerId);
        if (peer) peer[entry.source === 'mic' ? 'muted' : 'videoPaused'] = method === 'consumerPaused';
        break;
      }
      case 'activeSpeaker':
        this.speakerId = data.peerId;
        break;
    }
  }

  #newPeer(id, name) {
    // muted until a microphone shows up: someone without one is only listening
    return { id, name, muted: true, audio: null, video: null, videoPaused: false };
  }

  #removeConsumer(s, consumerId) {
    const entry = s.consumers.get(consumerId);
    if (!entry) return;
    s.consumers.delete(consumerId);
    entry.consumer.close();
    const peer = this.peers.find((p) => p.id === entry.peerId);
    if (!peer) return;
    if (entry.source === 'mic' && peer.audio === entry.consumer.track) {
      peer.audio = null;
      peer.muted = true;
    } else if (entry.source === 'cam' && peer.video === entry.consumer.track) {
      peer.video = null;
    }
  }

  #check(s) {
    if (s !== this.#session) throw new Error('Stale session');
  }

  /** The join sequence failed. */
  #fail(s, error) {
    if (s !== this.#session) return;
    console.warn(error);
    const fatal = error.code === 'bad_password' || (!this.#joinedOnce && Object.hasOwn(JOIN_ERRORS, error.code));
    if (!fatal) return this.#retry(s);
    this.leave();
    this.error = JOIN_ERRORS[error.code];
    this.errorCode = error.code;
  }

  #retry(s) {
    if (s !== this.#session) return;
    this.#dropSession();
    this.status = this.#joinedOnce ? 'reconnecting' : 'connecting';
    const delay = BACKOFF[Math.min(this.#attempt++, BACKOFF.length - 1)];
    this.#retryTimer = setTimeout(() => this.#connect(), delay);
  }

  #dropSession() {
    const s = this.#session;
    this.#session = null;
    this.selfId = this.speakerId = null;
    this.peers = [];
    this.needsTap = false;
    if (!s) return;
    clearTimeout(s.openTimer);
    for (const timer of s.iceTimers.values()) clearTimeout(timer);
    for (const { reject, timer } of s.pending.values()) {
      clearTimeout(timer);
      reject(new Error('Connection closed'));
    }
    s.pending.clear();
    s.ws.onopen = s.ws.onclose = s.ws.onmessage = null;
    s.ws.close();
    s.send?.close();
    s.recv?.close();
  }

  async #keepAwake() {
    if (this.status === 'idle' || !navigator.wakeLock) return;
    if (this.#wakeLock && !this.#wakeLock.released) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (this.status === 'idle' || (this.#wakeLock && !this.#wakeLock.released)) await lock.release();
      else this.#wakeLock = lock;
    } catch {
      // not allowed right now (battery saver, hidden tab): not important
    }
  }
}
