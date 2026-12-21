/** A form field that comes filled with a suggestion. What a person typed is never replaced. */
export class Suggested {
  value = $state('');
  #offered = $state('');

  /** Empty, or still the suggestion. */
  get replaceable() {
    return !this.value || this.value === this.#offered;
  }

  offer(next) {
    if (!this.replaceable) return;
    this.value = this.#offered = next;
  }

  clear() {
    this.value = this.#offered = '';
  }

  // Focusing selects a whole suggestion, so typing replaces it.
  select = (event) => {
    if (this.value === this.#offered) event.currentTarget.select();
  };

  // Keeps the click that focused the field from dropping that selection.
  hold = (event) => {
    if (this.value === this.#offered) event.preventDefault();
  };
}
