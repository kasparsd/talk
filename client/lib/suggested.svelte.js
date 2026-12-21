/** A form field that can hold a suggestion, put there only when asked for. */
export class Suggested {
  value = $state('');
  #offered = $state('');

  /** Replaces even what was typed: the press asked for it. */
  replace(next) {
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
