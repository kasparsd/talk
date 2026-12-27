import { mediaSample } from './performance.js';
import { audioLossDetector, subscriptions } from './loss.js';
import { cameraQuality, NORMAL, outgoingEstimate, scoreEstimate } from './camera-quality.js';
import { mouthLevel } from './mouth.js';
import { isFloating, isIOS } from './platform.js';
import { Device } from 'mediasoup-client';
import { currentSubscription } from './notifier.svelte.js';
import { load } from './settings.js';
import { chime, unlockSounds } from './sounds.js';

const BACKOFF = [1000, 2000, 4000, 8000];
const REQUEST_TIMEOUT = 10_000;
const ICE_TIMEOUT = 10_000;
const PROBE_TIMEOUT = 3000; // back from another app: how long the socket has to answer
const SETTLE = 1000; // and how long the browser has to give the mic and camera back by itself
const ECHO_PAUSE = 120_000; // after unmuting, how long not to mute for echo again

// voiceIsolation is the stronger filter; browsers without it ignore the line.
const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, voiceIsolation: true };
// Square, so phones held upright and computers look alike, and the floating window keeps its shape.
const VIDEO = {
  width: { ideal: 480 },
  height: { ideal: 480 },
  aspectRatio: { ideal: 1 },
  resizeMode: 'crop-and-scale',
  frameRate: { ideal: 24, max: 24 },
  facingMode: 'user',
};
// Enough to follow a game, without tiring the computer that is also running it. No system sound:
// it would play the others back to themselves.
const SCREEN = { video: { width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 15 } }, audio: false };
// After a reconnect the server may still hold the share for our dead connection.
const SCREEN_RETRY = 5000;
const SCREEN_RETRIES = 12;

/** Phones and tablets have no screen capture, though some offer the function. */
const canShareScreen = () =>
  !!navigator.mediaDevices?.getDisplayMedia && !isIOS() && !/Android|Mobile/.test(navigator.userAgent);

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
  // Not from the server: a password that worked in this call no longer does, so it was removed.
  removed: { field: 'password', key: 'removedJoin' },
};

/** The key of the message for a microphone ('mic') or camera ('cam') that did not start. */
function mediaProblem(error, device) {
  if (!navigator.mediaDevices?.getUserMedia) return 'needHttps';
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return `${device}Denied`;
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return `${device}Missing`;
  return `${device}InUse`;
}

const dead = (track) => track?.readyState === 'ended' || !!track?.muted;

/**
 * iOS decides by this what carries on behind another app: 'playback' while only listening,
 * 'play-and-record' with a mic. A mic cannot be opened under 'playback'.
 */
function audioSession(type) {
  if (navigator.audioSession) navigator.audioSession.type = type;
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
  face = $state(Number(load('face')) || 0); // which of the faces their name offers
  room = $state('');
  /** Whether Join call was pressed. Until then this is a listener and no permission is asked. */
  selfId = $state(null);
  peers = $state([]);
  speakerId = $state(null);
  /** The latest arrival or departure: { key: 'peerJoined' | 'peerLeft', name, face, rejoin? }. */
  peerEvent = $state.raw(null);
  micOn = $state(false); // until Mic is pressed, which is what asks for the microphone
  hasMic = $state(false);
  micBusy = $state(false);
  /** The mic was muted here because it was repeating the others. */
  echoMuted = $state(false);
  /** Who muted this mic, until it is pressed again. */
  mutedBy = $state('');
  micProblem = $state('');
  reconnects = 0;
  downloadLevel = $state(0);
  camerasPaused = $derived(this.downloadLevel >= 2);
  #resumeToken;
  level = $state(0); // how far your own face's mouth is open
  camOn = $state(false);
  camBusy = $state(false);
  camTrack = $state.raw(null);
  camProblem = $state('');
  /** { version, revision } of the server, for the debug section. */
  server = $state.raw(null);
  /** The camera is sent at a lower quality because the connection is weak. */
  videoReduced = $state(false);
  needsTap = $state(false);
  screenTrack = $state.raw(null);
  screenBusy = $state(false);
  /** '' or the key of a message */
  screenProblem = $state('');
  /** Who ended this screen share, until Share screen is pressed again. */
  shareStoppedBy = $state('');
  /** This browser can offer its screen. */
  canShare = canShareScreen();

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
  #reviveTimer;
  #echoAfter = 0;
  #screenShown = false; // the server has taken this capture before
  #screenTries = 0;
  #screenTimer;

  constructor() {
    const updateSubscriptions = () => this.#updateSubscriptions();
    for (const event of ['visibilitychange', 'enterpictureinpicture', 'leavepictureinpicture', 'webkitpresentationmodechanged']) {
      document.addEventListener(event, updateSubscriptions, true);
    }
    const back = () => this.#comeBack();
    document.addEventListener('visibilitychange', back);
    addEventListener('pageshow', back);
    addEventListener('online', back);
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

  /** Opens the room, listening only. `rejoin`: coming back to a call this tab was in, so nobody is notified again. */
  join({ name, room, password, rejoin = false }) {
    if (this.status !== 'idle') return;
    this.name = name;
    this.room = room;
    this.#password = password;
    this.error = null;
    this.errorCode = '';
    this.peerEvent = null;
    this.micOn = false;
    this.camOn = false;
    this.micProblem = this.camProblem = '';
    this.videoReduced = false;
    this.echoMuted = false;
    this.mutedBy = this.screenProblem = this.shareStoppedBy = '';
    this.#echoAfter = 0;
    this.reconnects = 0;
    this.#joinedOnce = false;
    this.#resumeToken = undefined;
    this.#entered = rejoin;
    this.#attempt = 0;
    this.#epoch++;
    audioSession('playback');
    unlockSounds();
    this.#connect();
    this.#keepAwake();
  }

  /** Rejects when the server has not taken the new name. Reconnects use it from then on. */
  async rename(name, face) {
    ({ name: this.name, face: this.face } = await this.request('rename', { name, face }));
  }

  leave() {
    this.#epoch++;
    clearTimeout(this.#retryTimer);
    clearTimeout(this.#reviveTimer);
    this.#dropSession();
    audioSession('auto');
    this.#micTrack?.stop();
    this.camTrack?.stop();
    this.screenTrack?.stop();
    clearTimeout(this.#screenTimer);
    this.#micTrack = this.camTrack = this.screenTrack = null;
    this.screenBusy = false;
    this.hasMic = this.camOn = this.micBusy = this.camBusy = false;
    this.status = 'idle';
    this.#wakeLock?.release().catch(() => {});
    this.#wakeLock = null;
  }

  /** Mutes someone else. Only they can unmute. */
  async mutePeer(peerId) {
    try {
      await this.request('mutePeer', { peerId });
    } catch (error) {
      console.warn(error); // they left, or the connection did: the tiles show it
    }
  }

  async toggleScreen() {
    if (this.screenBusy) return;
    this.screenProblem = this.shareStoppedBy = '';
    if (this.screenTrack) return this.#endScreen();
    const epoch = this.#epoch;
    this.screenBusy = true;
    try {
      const [track] = (await navigator.mediaDevices.getDisplayMedia(SCREEN)).getVideoTracks();
      if (epoch !== this.#epoch) return track.stop();
      track.contentHint = 'motion';
      // The browser's own "Stop sharing" bar.
      track.onended = () => {
        if (this.screenTrack === track) this.#endScreen();
      };
      this.screenTrack = track;
      this.#screenShown = false;
      this.#screenTries = 0;
      this.#syncScreen();
    } catch (error) {
      // Closing the browser's picker is not a problem; the computer refusing is.
      const cancelled = error.name === 'NotAllowedError' && !/system/i.test(error.message);
      if (epoch === this.#epoch && !cancelled) this.screenProblem = 'screenFailed';
    } finally {
      if (epoch === this.#epoch) this.screenBusy = false;
    }
  }

  /** Ends someone else's screen share. */
  async stopShare(peerId) {
    try {
      await this.request('stopShare', { peerId });
    } catch (error) {
      console.warn(error); // they left, or the connection did: the tiles show it
    }
  }

  #endScreen() {
    clearTimeout(this.#screenTimer);
    this.screenTrack?.stop();
    this.screenTrack = null;
    this.#syncScreen();
  }

  #syncScreen() {
    this.#enqueue('screenQueue', async (s) => {
      const track = this.screenTrack;
      if (s.screen && s.screen.track !== track) await this.#closeProducer(s, 'screen');
      if (!track || s.screen || s !== this.#session) return;
      try {
        s.screen = await s.send.produce({
          track,
          stopTracks: false,
          encodings: [
            { scaleResolutionDownBy: 3, maxBitrate: 96_000, maxFramerate: 2 },
            { scaleResolutionDownBy: 1, maxBitrate: 1_500_000, maxFramerate: 15 },
          ],
          appData: { source: 'screen' },
        });
        this.#screenShown = true;
        this.#screenTries = 0;
      } catch (error) {
        if (s !== this.#session || track !== this.screenTrack) return;
        const taken = error.code === 'screen_taken';
        if (taken && this.#screenShown && this.#screenTries++ < SCREEN_RETRIES) {
          clearTimeout(this.#screenTimer);
          this.#screenTimer = setTimeout(() => this.#syncScreen(), SCREEN_RETRY);
          return;
        }
        this.screenProblem = taken ? 'screenTaken' : 'screenFailed';
        this.#endScreen();
      }
    });
  }

  muteForEcho() {
    if (!this.micOn || !this.#micTrack || this.micBusy || Date.now() < this.#echoAfter) return;
    this.toggleMic();
    this.echoMuted = true;
  }

  async toggleMic() {
    if (this.micBusy) return;
    this.mutedBy = '';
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
    if (!this.camOn) return this.#openCam();
    this.camOn = false;
    this.camTrack?.stop();
    this.camTrack = null;
    this.#syncCam();
  }

  /** Turns the camera on, or replaces one that stopped. */
  async #openCam() {
    const epoch = this.#epoch;
    this.camBusy = true;
    this.camTrack?.stop(); // iOS allows one capture at a time
    try {
      const track = await getTrack({ video: VIDEO });
      if (epoch !== this.#epoch) return track.stop();
      track.onended = () => {
        // Behind another app it waits for the return.
        if (this.camTrack === track && document.visibilityState === 'visible') this.#openCam();
      };
      this.camTrack = track;
      this.camOn = true;
    } catch (error) {
      if (epoch !== this.#epoch) return;
      this.camTrack = null;
      this.camOn = false;
      this.camProblem = mediaProblem(error, 'cam');
    } finally {
      if (epoch === this.#epoch) this.camBusy = false;
    }
    this.#syncCam();
  }

  async #openMic() {
    const epoch = this.#epoch;
    this.micBusy = true;
    audioSession('auto');
    try {
      const track = await getTrack({ audio: AUDIO });
      if (epoch !== this.#epoch) return track.stop();
      // A replacement is as muted as the one before.
      track.enabled = this.micOn;
      track.onended = () => {
        // Headset unplugged and the like: try whatever microphone is left.
        if (this.#micTrack === track && document.visibilityState === 'visible') this.#reviveMic();
      };
      this.#micTrack = track;
      this.hasMic = true;
      this.micProblem = '';
      // Only now: set before the permission, it can send the sound to an iPhone's earpiece.
      audioSession('play-and-record');
    } catch (error) {
      if (epoch !== this.#epoch) return;
      this.micProblem = mediaProblem(error, 'mic');
      audioSession('playback');
    } finally {
      if (epoch === this.#epoch) this.micBusy = false;
    }
  }

  async #reviveMic() {
    if (this.micBusy) return;
    this.#micTrack?.stop();
    this.#micTrack = null;
    this.hasMic = false;
    await this.#openMic();
    this.#syncMic();
  }

  #updateSubscriptions() {
    const s = this.#session;
    if (!s?.ready) return;
    const level = this.downloadLevel;
    const visible = !document.hidden || isFloating();
    const { camera, voices } = subscriptions(this.peers, s.speakers, level);
    for (const peer of this.peers) peer.limited = level > 0 && peer.id !== camera;
    for (const [consumerId, entry] of s.consumers) {
      const { source, peerId } = entry;
      const low = source === 'screen' && level > 0;
      let wanted;
      if (source === 'mic') wanted = !voices || voices.includes(peerId);
      else if (source === 'screen') wanted = visible && level < 3;
      else wanted = visible && (!level || peerId === camera);
      if (entry.receiving === wanted && (!wanted || entry.low === low)) continue;
      entry.receiving = wanted;
      entry.low = low;
      this.#request(s, wanted ? 'resumeConsumer' : 'pauseConsumer', { consumerId, low })
        .catch(ignoreRejection)
        .catch(() => this.#retry(s));
    }
  }

  // Each measurement run owns its baseline. A replacement transport starts fresh counters.
  performanceSampler() {
    let last, measure;
    return async () => {
      const s = this.#session;
      if (!s?.ready) return null;
      if (last !== s) {
        last = s;
        measure = mediaSample();
      }
      const reports = await Promise.all([s.recv.getStats(), s.send.getStats()]);
      if (s !== this.#session) return null;
      const screens = new Set();
      const pausedMics = new Set();
      for (const { consumer, source, receiving } of s.consumers.values()) {
        const ids = source === 'screen' ? screens : source === 'mic' && !receiving ? pausedMics : null;
        if (!ids) continue;
        ids.add(consumer.track.id);
        for (const encoding of consumer.rtpParameters.encodings) {
          if (encoding.ssrc != null) ids.add(encoding.ssrc);
        }
      }
      return measure(reports.flatMap((report) => [...report.values()]), screens, pausedMics);
    };
  }

  // Reads how loud everyone is from the audio already flowing, to move the mouths.
  watchLevels() {
    const timer = setInterval(async () => {
      const s = this.#session;
      if (!s?.ready) return;
      for (const { consumer, peerId, source } of s.consumers.values()) {
        const peer = source === 'mic' && this.peers.find((p) => p.id === peerId);
        if (!peer) continue;
        // A muted mic sends nothing, which would leave its last loudness standing.
        const [heard] = peer.muted ? [] : (consumer.rtpReceiver?.getSynchronizationSources?.() ?? []);
        peer.level = mouthLevel(heard?.audioLevel);
      }
      // Your own voice is not received, so it is read from what is being sent.
      let volume = 0;
      if (this.micOn && s.mic) {
        for (const report of (await s.mic.getStats().catch(() => new Map())).values()) {
          if (report.type === 'media-source') volume = report.audioLevel;
        }
      }
      if (s === this.#session) this.level = mouthLevel(volume);
    }, 100);
    return () => {
      clearInterval(timer);
      this.level = 0;
      for (const peer of this.peers) peer.level = 0;
    };
  }

  watchAudioLoss() {
    const s = this.#session;
    let detect = audioLossDetector();
    let stopped = false;
    const timer = setInterval(async () => {
      if (s.recv.connectionState !== 'connected') {
        detect = audioLossDetector();
        return;
      }
      const reports = await s.recv.getStats().catch(() => null);
      if (stopped || !reports || s !== this.#session) return;
      const level = detect(reports, this.downloadLevel);
      if (level === this.downloadLevel) return;
      this.downloadLevel = level;
      this.#updateSubscriptions();
    }, 2000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }

  resumeCameras() {
    this.downloadLevel = 0;
    this.#updateSubscriptions();
  }

  // Back from another app, or back online. iOS may have suspended the page, closed the socket
  // without saying, and taken the mic or camera away. Nothing here changes what is muted.
  #comeBack() {
    if (this.status === 'idle' || document.visibilityState !== 'visible') return;
    this.#keepAwake();
    this.#attempt = 0;
    const s = this.#session;
    if (!s) {
      // Waiting to reconnect: no more waiting.
      clearTimeout(this.#retryTimer);
      this.#connect();
    } else if (s.ws.readyState > WebSocket.OPEN) {
      this.#retry(s, 0);
    } else if (s.ready) {
      this.#probe(s);
      for (const transport of [s.send, s.recv]) {
        if (transport.connectionState !== 'failed' && transport.connectionState !== 'disconnected') continue;
        clearTimeout(s.iceTimers.get(transport));
        s.iceTimers.delete(transport);
        this.#restartIce(s, transport);
      }
    }
    clearTimeout(this.#reviveTimer);
    this.#reviveTimer = setTimeout(() => {
      if (this.hasMic && dead(this.#micTrack)) this.#reviveMic();
      if (this.camOn && !this.camBusy && dead(this.camTrack)) this.#openCam();
    }, SETTLE);
  }

  /** Any answer shows the socket is alive, also the refusal of a method the server does not have. */
  #probe(s) {
    this.#request(s, 'ping', {}, PROBE_TIMEOUT, 0).catch(() => {});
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
        codecOptions: { opusFec: true, opusDtx: true, opusMaxAverageBitrate: 20_000, opusPtime: 40 },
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
        if (s === this.#session) this.#watchCameraQuality(s, s.cam);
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

  #watchCameraQuality(s, producer) {
    const policy = cameraQuality();
    let busy = false;
    s.cameraQualityTimer = setInterval(async () => {
      if (busy) return;
      if (document.hidden || s.send.connectionState !== 'connected') {
        policy.sample(null);
        return;
      }
      busy = true;
      try {
        // The browser's own estimate where it has one, otherwise how well the server receives the camera.
        let estimate = outgoingEstimate(await s.send.getStats());
        estimate ??= scoreEstimate((await this.#request(s, 'cameraScore')).score);
        if (s !== this.#session || s.cam !== producer) return;
        const bitrate = policy.sample(estimate);
        if (bitrate != null) {
          await producer.setRtpEncodingParameters({ maxBitrate: bitrate });
          policy.applied(bitrate);
          this.videoReduced = bitrate !== NORMAL;
        }
      } catch {
        // Stats and encoder controls are not available in every browser.
      } finally {
        busy = false;
      }
    }, 5000);
  }

  async #closeProducer(s, source) {
    const producer = s[source];
    if (source === 'cam') {
      clearInterval(s.cameraQualityTimer);
      this.videoReduced = false;
    }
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
      screenQueue: Promise.resolve(),
      speakers: [],
      ready: false,
      send: null,
      recv: null,
      mic: null,
      cam: null,
      screen: null,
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
      face: this.face,
      rejoin: this.#entered,
      resumeToken: this.#resumeToken,
      pushEndpoint,
    });
    this.#check(s);
    this.#resumeToken = joined.resumeToken;
    this.#entered = true;
    this.#pushKey = joined.pushKey;
    this.server = joined.server ?? null;
    // Assigned before any further await so that later peerJoined/peerLeft apply on top.
    this.selfId = joined.peerId;
    this.peers = joined.peers.map(({ id, name, face }) => this.#newPeer(id, name, face));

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
    this.#updateSubscriptions();
    if (this.#joinedOnce) this.reconnects++;
    this.#joinedOnce = true;
    this.#attempt = 0;
    this.status = 'connected';
    this.#syncMic();
    this.#syncCam();
    this.#syncScreen();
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

  #request(s, method, data = {}, timeout = REQUEST_TIMEOUT, retryIn) {
    return new Promise((resolve, reject) => {
      if (!s || s !== this.#session || s.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Not connected'));
        return;
      }
      const id = s.nextId++;
      const timer = setTimeout(() => {
        s.pending.delete(id);
        reject(new Error(`${method} timed out`));
        this.#retry(s, retryIn); // a socket that does not answer is dead
      }, timeout);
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
        chime('join');
        this.peerEvent = { key: 'peerJoined', name: data.name, face: data.face, rejoin: data.rejoin };
        this.peers = [...this.peers.filter((p) => p.id !== data.id), this.#newPeer(data.id, data.name, data.face)];
        break;
      case 'peerRenamed': {
        const peer = this.peers.find((p) => p.id === data.peerId);
        if (peer) ({ name: peer.name, face: peer.face } = data);
        break;
      }
      case 'peerLeft': {
        chime('leave');
        const { name = '', face } = this.peers.find((p) => p.id === data.id) ?? {};
        this.peerEvent = { key: 'peerLeft', name, face };
        for (const [id, entry] of s.consumers) {
          if (entry.peerId === data.id) this.#removeConsumer(s, id);
        }
        this.peers = this.peers.filter((p) => p.id !== data.id);
        this.#updateSubscriptions();
        break;
      }
      case 'newConsumer': {
        const { peerId, consumerId, producerId, kind, source, rtpParameters, paused } = data;
        const consumer = await s.recv.consume({ id: consumerId, producerId, kind, rtpParameters, streamId: peerId });
        if (s !== this.#session) return consumer.close();
        s.consumers.set(consumerId, { consumer, peerId, source, receiving: false });
        const peer = this.peers.find((p) => p.id === peerId);
        if (peer && source === 'mic') {
          peer.audio = consumer.track;
          peer.muted = paused;
        } else if (peer && source === 'screen') {
          peer.screen = consumer.track;
        } else if (peer) {
          peer.video = consumer.track;
          peer.videoPaused = paused;
        }
        this.#updateSubscriptions();
        break;
      }
      case 'consumerClosed':
        this.#removeConsumer(s, data.consumerId);
        this.#updateSubscriptions();
        break;
      case 'consumerPaused':
      case 'consumerResumed': {
        const entry = s.consumers.get(data.consumerId);
        const peer = entry && this.peers.find((p) => p.id === entry.peerId);
        if (peer) peer[entry.source === 'mic' ? 'muted' : 'videoPaused'] = method === 'consumerPaused';
        this.#updateSubscriptions();
        break;
      }
      case 'shareStopped':
        if (!this.screenTrack) break;
        this.shareStoppedBy = data.name;
        this.#endScreen();
        break;
      case 'mutedBy':
        // The same as pressing Mic: a reconnect or a queued sync keeps it off.
        if (!this.micOn) break;
        this.micOn = false;
        if (this.#micTrack) this.#micTrack.enabled = false;
        this.mutedBy = data.name;
        this.#syncMic();
        break;
      case 'activeSpeaker':
        this.speakerId = data.peerId;
        if (data.speakers) {
          s.speakers = [...new Set([...data.speakers, ...s.speakers])].slice(0, 4);
          if (this.downloadLevel) this.#updateSubscriptions();
        }
        break;
    }
  }

  #newPeer(id, name, face) {
    // muted until a microphone shows up: someone without one is only listening
    return { id, name, face, level: 0, muted: true, audio: null, video: null, videoPaused: false, screen: null };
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
    } else if (entry.source === 'screen' && peer.screen === entry.consumer.track) {
      peer.screen = null;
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
    const code = error.code === 'bad_password' && this.#joinedOnce ? 'removed' : error.code;
    this.leave();
    this.error = JOIN_ERRORS[code];
    this.errorCode = code;
  }

  #retry(s, delay) {
    if (s !== this.#session) return;
    this.#dropSession();
    this.status = this.#joinedOnce ? 'reconnecting' : 'connecting';
    delay ??= BACKOFF[Math.min(this.#attempt++, BACKOFF.length - 1)];
    this.#retryTimer = setTimeout(() => this.#connect(), delay);
  }

  #dropSession() {
    const s = this.#session;
    this.#session = null;
    this.downloadLevel = 0;
    this.selfId = this.speakerId = null;
    this.peers = [];
    this.needsTap = false;
    if (!s) return;
    clearInterval(s.cameraQualityTimer);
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
