/** iPhone or iPad, including an iPad that says it is a Mac. */
export const isIOS = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Video that can float over other apps: the standard way, or Safari's own. */
export const canFloat = () =>
  document.pictureInPictureEnabled || !!document.createElement('video').webkitSupportsPresentationMode?.('picture-in-picture');

export const isFloating = () => !!document.pictureInPictureElement ||
  [...document.querySelectorAll('video')].some((video) => video.webkitPresentationMode === 'picture-in-picture');

/** Buttons that open and close a dialog by themselves: command and commandfor. */
export const hasInvokers = () => 'commandForElement' in HTMLButtonElement.prototype;

/** Dialogs that close on a press outside them: closedby="any". Safari has none yet. */
export const hasLightDismiss = () => 'closedBy' in HTMLDialogElement.prototype;

/**
 * Spread on a button to open ('show-modal') or close ('close') the dialog with this id,
 * by the browser's own commands where it has them.
 */
export const invoke = (command, id) =>
  hasInvokers()
    ? { command, commandfor: id }
    : { onclick: () => document.getElementById(id)[command === 'close' ? 'close' : 'showModal']() };
