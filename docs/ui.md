# Interface

These rules are adopted from FediTap's component guide (`activitypub-share`, `docs/ux/components.md`), cut down to what this app needs. A clean web page made of the browser's own elements, not a copy of a phone app. All styles live in one file, `client/app.css`.

## Principles

- **Reuse before inventing.** Style elements first (`h1`, `p`, `label`, `input`, `button`, `details`). Add a class only where an element cannot do the job; every class is used.
- **One prominent action per screen.** At most one filled button (Join room, Join call, Log in, Create). Everything else is bordered.
- **Progressive disclosure.** Show the one thing the person came to do.
- **No decoration.** No shadows, gradients, emoji, tinted boxes or side borders. A tint means "this can be pressed". Cards are only for a person's tile and a problem, never nested.
- **Every control has its states** from real pseudo-classes and attributes: hover, active, `:focus-visible`, `:disabled`, `aria-pressed`, `aria-busy`, `aria-invalid`.
- **Native and self-adjusting.** 44 px targets in `rem`, system fonts and colours, light and dark by themselves. No theme toggle, no transitions.

## Tokens and scale

A value that is not here does not belong in the CSS.

| Token | Value |
|---|---|
| `--quiet` | `CanvasText` 65% mixed into `Canvas` |
| `--line` | `CanvasText` 45% mixed into `Canvas` |
| `--fill`, `--fill-off`, `--fill-pressed` | `CanvasText` 8%, 4%, 16% mixed into `Canvas` |
| `--accent` | `#006fa6`, `#00a6f5` in dark |
| `--danger` | `red` 70% mixed into `CanvasText` |
| `--space-1` to `--space-4` | 0.5, 1, 1.5, 2.5rem |
| `--small`, `--radius`, `--target` | 0.875rem, 0.5rem, 2.75rem |
| `--rule`, `--focus` | `1px solid var(--line)`, `2px solid var(--accent)` |

- Font: `system-ui`, 1rem, line height 1.45. Two sizes (1rem, `--small`), two weights (400, 600). Headings differ by weight and space only. No uppercase, letter-spacing or italics.
- Focus ring is offset 2px. One centred column, 36rem at most, with safe-area padding.
- Siblings are spaced by one rule (`> * + *`), without wrapper elements added only for spacing.

## Controls

- **Buttons are tinted and bordered; fields are bordered and untinted.** Buttons directly in a section or form fill the width. Hover is a `CanvasText` border; pressed is `--fill-pressed`.
- **Primary:** accent fill, `Canvas` label.
- **States:** hover only where there is a pointer; pressed, focus, disabled and busy always. Disabled and busy buttons do not react.
- **On** (`aria-pressed="true"`): accent border, label and filled icon on an 8% accent tint, never a solid fill.
- **Disabled:** `--quiet` text on `--fill-off`.
- **Busy:** `aria-busy`, and the label says what is happening ("Joining…").
- **Icons** are inline `svg`, `aria-hidden`, beside their word.

## Messages

- **A problem** is one card (`.problem`): danger outline, `role="alert"`, a `<strong>` heading, what to do, then any button. It sits under the field it belongs to, which gets `aria-invalid`. Fields are never hidden or cleared by an error. Forms are `novalidate` and report errors the same way.
- **A lasting notice** that is not a failure (listening only, no microphone) is the same card with an accent outline and an "i" (`.notice`).
- **A status** ("Invite link copied") is a short inverted pill at the bottom of the screen (`.pill`), shown for a few seconds. It is `aria-hidden`; a visually hidden `role="status"` line carries the same text. Empty live regions stay in the page.

Layout sizes outside the scale: icons and the notice "i" 1.25rem, call controls 5rem tall with 2rem icons, the initial circle 4rem, tiles at least 10rem wide, round corners on circles and the pill.

## Screens

Every screen has the **EN / LV** switcher on its own row at the top. Every visible string, accessible name and notification exists in both languages in `client/lib/i18n.svelte.js`; new text is added to both. Avoid wording that would need a person's name declined.

- **Join:** when the room and password are already known (invite link or remembered), only `h1` "Join <room>", the Name field and the Join room button, with a quiet "Use another room or password" link. Otherwise, or after a wrong password or unknown room, the full form: Name, Room, Password and Join room, with a quiet "Manage rooms" link to `/admin`. No help text; placeholders show the shape.
- **Admin login:** `h1`, Admin password, Log in, and a link back.
- **Admin:** the create-room field and button, then a `details` per room, its summary showing the name and who is in it. Inside: the passwords as a `.list` (label, password, Copy link, Remove), an add row (label, optional password, Add) and Delete room. Removing and deleting ask in place: the row becomes the question with Cancel and a `.destructive` button (red label).
- **Call:** `h1` with the room name, the **Switch room** menu (joined rooms and "Another room") and the **Notify me** toggle (a short Add to Home Screen hint instead on iOS in the browser; hidden where unsupported), a grid of tiles, then the controls, kept at the bottom of the screen. Before joining: a full-width primary **Join call**, then Invite and Leave side by side. After: Mic, Camera, Invite and Leave as equal buttons, two by two.
- **Call controls** are large: at least 5rem tall with a 2rem icon above the label. The label states what is true now: **Mic on**, **Mic off**, **No mic** (blocked or missing), **Camera on**, **Camera off**. On is accent with a filled icon. Mic off and No mic are `--danger` (border, label, 8% tint) with a crossed icon, because not being heard is what a child must notice. Camera off is the normal resting look with a crossed icon. The buttons keep `aria-pressed`, and their accessible names stay "Mic" and "Camera". On a short landscape screen they sit in one row of four. Leave is not destructive: it loses nothing.
- **Own name:** on your own tile the name is a button with a pencil that opens a Name and Save popover.
- **Echo:** after an automatic mute, a `.notice` says so and suggests headphones.
- **Tile:** video, or a round initial on one of eight `oklch` fills at lightness 0.5 (hues 240, 60, 355, 190, 280, 25, 135, 320; classes, because the CSP forbids inline styles), with the name below. Talking: a 3px accent border (the one exception to the single border width, so a child can see it). Muted: a crossed-mic icon with an accessible label.

## Copy

Every word earns its place.

- A label names the thing in one to three words.
- No help text unless someone would otherwise make a mistake, and then one short sentence.
- Buttons are verbs or nouns of one or two words, with no sentences or trailing ellipses except while busy.
- Errors and statuses state the result or the fix, not the process, in words a child can read.
- Same thing, same word everywhere.
