const BACKOFF = [1000, 2000, 4000, 8000];
const REQUEST_TIMEOUT = 10_000;
const POLL_INTERVAL = 5000;

/**
 * Administration over the signaling socket. The admin password is kept in memory
 * only, to log in again when the connection drops.
 */
export class Admin {
  /** null until logged in */
  rooms = $state.raw(null);
  stats = $state.raw(null);
  online = $state(true);
  busy = $state(false);
  /** Why logging in failed: '', 'bad_password', 'locked_out' or another code. */
  error = $state('');

  #password = '';
  #ws = null;
  #abort = null; // rejects a connection attempt whose socket is gone
  #pending = new Map();
  #nextId = 1;
  #attempt = 0;
  #retryTimer;
  #pollTimer;

  async login(password) {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.#password = password;
    try {
      await this.#open();
      this.#pollTimer = setInterval(() => {
        if (this.online && !this.#pending.size) this.request('adminRooms').catch(() => {});
      }, POLL_INTERVAL);
    } catch (error) {
      this.stop();
      this.error = error.code ?? 'offline';
    } finally {
      this.busy = false;
    }
  }

  stop() {
    this.#password = '';
    this.rooms = null;
    this.online = true;
    clearTimeout(this.#retryTimer);
    clearInterval(this.#pollTimer);
    this.#drop();
  }

  /** Answers with the response data. All methods but `suggest` bring the new list of rooms. */
  async request(method, data = {}) {
    if (!this.online) throw new Error('Not connected');
    return this.#send(method, data);
  }

  /** Connects and logs in. */
  #open() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      const timer = setTimeout(() => this.#drop(), REQUEST_TIMEOUT);
      this.#ws = ws;
      this.#abort = (error) => {
        clearTimeout(timer);
        reject(error);
      };
      ws.onopen = () => {
        clearTimeout(timer);
        this.#send('adminLogin', { password: this.#password }).then(() => {
          this.online = true;
          this.#attempt = 0;
          resolve();
        }, reject);
      };
      ws.onclose = () => this.#drop();
      ws.onmessage = ({ data }) => this.#receive(data);
    });
  }

  #send(method, data) {
    return new Promise((resolve, reject) => {
      if (this.#ws?.readyState !== WebSocket.OPEN) return reject(new Error('Not connected'));
      const id = this.#nextId++;
      // A socket that does not answer is dead.
      const timer = setTimeout(() => this.#drop(), REQUEST_TIMEOUT);
      this.#pending.set(id, { resolve, reject, timer });
      this.#ws.send(JSON.stringify({ id, method, data }));
    });
  }

  #receive(raw) {
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    const pending = this.#pending.get(message.id);
    if (!pending) return;
    this.#pending.delete(message.id);
    clearTimeout(pending.timer);
    if (message.ok) {
      if (message.data.stats) this.stats = message.data.stats;
      if (message.data.rooms) this.rooms = message.data.rooms;
      pending.resolve(message.data);
    } else {
      pending.reject(Object.assign(new Error(message.error?.message), { code: message.error?.code }));
    }
  }

  /** Closes the socket. While logged in, another one is opened. */
  #drop() {
    const ws = this.#ws;
    if (!ws) return;
    this.#ws = null;
    ws.onopen = ws.onclose = ws.onmessage = null;
    ws.close();
    const closed = new Error('Connection closed');
    for (const { reject, timer } of this.#pending.values()) {
      clearTimeout(timer);
      reject(closed);
    }
    this.#pending.clear();
    this.#abort?.(closed);
    this.#abort = null;
    if (this.rooms === null) return;
    this.online = false;
    clearTimeout(this.#retryTimer);
    const delay = BACKOFF[Math.min(this.#attempt++, BACKOFF.length - 1)];
    this.#retryTimer = setTimeout(() => this.#reopen(), delay);
  }

  #reopen() {
    this.#open().catch((error) => {
      // The password was changed on the server: ask for it again. Anything else is retried.
      if (error.code !== 'bad_password') return;
      this.stop();
      this.error = error.code;
    });
  }
}
