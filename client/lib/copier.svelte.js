/** Copies an invite link. `copied` is true for a few seconds; `link` is set when copying is not possible. */
export class Copier {
  copied = $state(false);
  link = $state('');
  #timer;

  async copy(url) {
    clearTimeout(this.#timer);
    try {
      await navigator.clipboard.writeText(url);
      this.link = '';
      this.copied = true;
      this.#timer = setTimeout(() => (this.copied = false), 5000);
    } catch {
      this.copied = false;
      this.link = url;
    }
  }
}
