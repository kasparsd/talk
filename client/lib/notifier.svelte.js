// Notifications when someone enters a room, chosen per room on this device: Web Push while away from
// it, and from the page itself while in it with another window in front. The browser
// has one push subscription for the whole site, so turning a room off never cancels it.
import { isIOS } from './platform.js';
import { load, save } from './settings.js';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iOS offers push only to apps opened from the Home Screen. */
const needsInstall = () =>
  isSecureContext &&
  isIOS() &&
  !matchMedia('(display-mode: standalone)').matches;

/** This browser's push subscription, if it has one. */
export async function currentSubscription() {
  if (!supported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    return (await registration?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

async function subscribeBrowser(applicationServerKey) {
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  const oldKey = old?.options.applicationServerKey;
  // A subscription made for another server key cannot be used or replaced in place.
  if (oldKey) {
    const same = new Uint8Array(oldKey).toBase64({ alphabet: 'base64url', omitPadding: true }) === applicationServerKey;
    if (!same) await old.unsubscribe();
  }
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
}

export class Notifier {
  /** 'off' | 'on' | 'starting' | 'stopping' | 'blocked' | 'install' | 'unsupported' */
  state = $state('off');
  /** '' or the key of a message */
  problem = $state('');
  #call;
  #key;

  constructor(call) {
    this.#call = call;
    this.#key = `notify.${call.room}`;
    if (!supported()) this.state = needsInstall() ? 'install' : 'unsupported';
    else if (Notification.permission === 'denied') this.state = 'blocked';
    // Allowing them in the browser's settings while the page is open makes the button work again.
    navigator.permissions?.query({ name: 'notifications' }).then(
      (status) => {
        status.onchange = () => {
          if (status.state === 'denied') this.state = 'blocked';
          else if (this.state === 'blocked') this.state = 'off';
        };
      },
      () => {},
    );
  }

  /** Call when the room is connected. Never asks for permission. */
  resume() {
    if (supported() && load(this.#key)) this.#start(false);
  }

  /** Someone came into the room of this call. Only said when this window is not the one in use. */
  async arrived(name) {
    if (this.state !== 'on' || document.hasFocus()) return;
    // Through the service worker: the same look and tap as a push, and Android allows no other way.
    const { active } = await navigator.serviceWorker.ready;
    active.postMessage({ room: this.#call.room, name });
  }

  toggle() {
    if (this.state === 'on') this.#stop();
    else this.#start(true);
  }

  async #start(ask) {
    if (this.state === 'starting' || this.state === 'stopping') return;
    this.state = 'starting';
    this.problem = '';
    try {
      // First, while the press still counts as a user gesture.
      const permission = ask ? await Notification.requestPermission() : Notification.permission;
      if (permission !== 'granted') {
        this.state = permission === 'denied' ? 'blocked' : 'off';
        return;
      }
      const { endpoint, keys } = (await subscribeBrowser(this.#call.pushKey)).toJSON();
      await this.#call.request('subscribe', { subscription: { endpoint, keys } });
      save(this.#key, 'on');
      this.state = 'on';
    } catch (error) {
      this.#failed(error, 'off');
    }
  }

  async #stop() {
    this.state = 'stopping';
    this.problem = '';
    try {
      const subscription = await currentSubscription();
      if (subscription) await this.#call.request('unsubscribe', { endpoint: subscription.endpoint });
      save(this.#key, '');
      this.state = 'off';
    } catch (error) {
      this.#failed(error, 'on');
    }
  }

  #failed(error, state) {
    console.warn(error);
    this.state = state;
    // A lost connection has its own notice, and resume() tries again.
    if (this.#call.status === 'connected') this.problem = 'notifyFailed';
  }
}
