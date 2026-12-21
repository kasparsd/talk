# Interface

These rules are adopted from FediTap's component guide (`activitypub-share`, `docs/ux/components.md`), cut down to what this app needs. A clean web page made of the browser's own elements, not a copy of a phone app. All styles live in one file, `client/app.css`.

## Principles

- **Reuse before inventing.** Style elements first (`h1`, `p`, `label`, `input`, `button`, `details`). Add a class only where an element cannot do the job; every class is used.
- **Zoom:** pinch-to-zoom always works; double-tap zoom is off (`touch-action: manipulation`), and fields use at least 16px text so iOS does not zoom on focus. Never `user-scalable=no`.
- **One prominent action per screen.** At most one filled button (Join room, Log in, Create). Everything else is bordered.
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
- **On** (`aria-pressed="true"`): accent border, label and filled icon on an 8% accent tint. The call controls are the exception: there On is a solid fill (see Call controls).
- **Disabled:** `--quiet` text on `--fill-off`.
- **Busy:** `aria-busy`, and the label says what is happening ("Joining…").
- **Icons** are inline `svg`, `aria-hidden`, beside their word.

## Messages

- **A problem** is one card (`.problem`): danger outline, `role="alert"`, a `<strong>` heading, what to do, then any button. It sits under the field it belongs to, which gets `aria-invalid`. Fields are never hidden or cleared by an error. Forms are `novalidate` and report errors the same way.
- **A lasting notice** that is not a failure (listening only, no microphone) is the same card with an accent outline and an "i" (`.notice`).
- **A status** ("Invite link copied") is a short inverted pill at the bottom of the screen (`.pill`), shown for a few seconds. It is `aria-hidden`; a visually hidden `role="status"` line carries the same text. Empty live regions stay in the page.

Layout sizes outside the scale: icons and the notice "i" 1.25rem, call controls 5rem tall with 2rem icons, the avatar 4.5rem (2.75rem in the strip), tiles at least 10rem wide, round corners on circles and the pill.

## Screens

Every screen has a **Settings** gear in the top right. It opens a popover with Language ("English", "Latviešu"); in a mock call it also has a **Test** section (people count, Remove person, Add person, Fake screen share). Nothing for testing shows outside it. Every visible string, accessible name and notification exists in both languages in `client/lib/i18n.svelte.js`; new text is added to both. Avoid wording that would need a person's name declined.

- **Join:** when the room and password are already known (invite link or remembered), only `h1` "Join <room>", the Name field and the Join room button, with a quiet "Use another room or password" link. Otherwise, or after a wrong password or unknown room, the full form: Name, Room, Password and Join room, with a quiet "Manage rooms" link to `/admin`. No help text; placeholders show the shape, but the room name has none.
- **Admin login:** `h1`, Admin password, Log in, and a link back.
- **Admin:** a collapsed Server status summary while connected, then the create-room form (room name and password, both already filled with readable suggestions, **Suggest others** and **Create**), then a `details` per room, its summary showing the name and who is in it. A room just created is open, with its first **Copy link** focused. Focusing a suggested value selects it all, so typing replaces it; a typed value is never replaced. Inside: the passwords as a `.list` (label, password, Copy link, Remove), an add row (label, password with a suggestion, Add) and Delete room. Removing and deleting ask in place: the row becomes the question with Cancel and a `.destructive` button (red label).
- **Call:** a top bar with the room dropdown (the current room, other joined rooms and "Another room"), the Invite icon button, the Grid/Speaker choice and Settings; a grid of tiles, then the controls, kept at the bottom of the screen. Mic, Camera, Share screen (where the browser can) and Leave. The mic starts off; pressing Mic the first time asks for the microphone, and **No mic** appears only if that fails.
- **Call controls** are large: at least 5rem tall with a 2rem icon above the label. The label states what is true now: **Mic on**, **Mic off**, **No mic** (blocked or missing), **Camera on**, **Camera off**. On is a solid accent fill with a `Canvas` label, a filled icon and a ring outside the button (a 2px gap, then 2px accent), so it is told apart by more than its fill. Keyboard focus on these buttons is a thicker `CanvasText` outline further out, so the two are never confused. Mic off and Camera off are the normal resting look with a crossed icon. Only No mic is `--danger` (border, label, 8% tint), because it is not the person's own choice and they cannot be heard until it is fixed. The buttons keep `aria-pressed`, and their accessible names stay "Mic" and "Camera". They sit in one row; four wrap two by two on a narrow screen. Leave is not destructive: it loses nothing.
- **Settings** (the gear): language on every screen; on the call screen also **Notifications** with the **Notify me** toggle for this room and any problem with it, or the Home Screen advice on iOS in the browser. That advice also shows once on the call screen as a `.notice` with **Understood**, which hides it on that device for good. Only one-time advice can be dismissed.
- **Own name:** your whole tile is a button (marked by a pencil beside your name) that opens a centred dialog with the name, nine faces to pick from (a row each of animals, robots and pixel heads) (radio buttons, redrawn as the name is typed) and Save, closed by Escape, a press outside or Cancel. It uses invoker commands and `closedby` where the browser has them.
- **Views:** Grid shows everyone equally. On short landscape screens the room selector uses the available toolbar space and grid pictures switch to 16∶9 so more names fit above the controls. Speaker gives the large spot to whoever last talked for 2 s, with the others in a strip.
- **Screen share:** someone else's screen takes the large spot in both views, uncropped, with **Full screen** and **Stop sharing**. Your own is not shown back to you. The button reads **Sharing screen** while it runs and is disabled while another person shares.
- **Performance:** a collapsed section in real call settings. Starting a measurement shows live rates and quality. Stop keeps the last reading available for download until leaving or starting again.
- **Small window:** shown where the browser has picture in picture; it floats the active speaker over other apps: their camera, or their face and name when it is off. Cameras are requested square and the face card is square too, so the window does not change shape between speakers. While you are alone it looks disabled, and pressing it says why in a short status pill.
- **Slow connection:** when Talk pauses incoming cameras, avatars replace the pictures and a notice offers **Show cameras**. The local camera button still describes what other people can see.
- **Muted for you:** when someone else mutes you, or echo does, a snackbar above the call controls says so and has an **Unmute** button. It stays until the mic is on again.
- **Name:** a filled, borderless pill at the bottom left of the picture, one line; your own pencil sits opposite it.
- **Tile:** video, or a face drawn from the name and the person's pick (`client/lib/avatar.js`: an animal in its own colour (cat, dog, rabbit, frog, fox, panda, pig, owl or bear; the name picks three), or a robot or pixel head in one of ten colours; the same on every device), flat, without outlines, the same colours in light and dark (classes, because the CSP forbids inline styles) and hidden from screen readers, with the name below on one small left-aligned line: cut to 16 characters with "…" (full name in the tooltip of a tile that can be pressed, and for screen readers), "(you)" never cut. While someone without video talks, the face's mouth opens in four steps with their loudness, exaggerated so that a shout looks like one; at the shout step the head shakes too (a round mouth, a robot's sound meter, or growing blocks); it stays still with reduced motion, and always while they are muted, so a face never gives away a voice or a noisy room. Talking: a 3px accent border (the one exception to the single border width, so a child can see it). Muted: a crossed-mic icon in a small dark filled circle in the top-left corner, with an accessible label. Status labels are filled and borderless; bordered things are pressable. Cards are otherwise clean: pressing another person's tile (only while their mic is on) opens a small popover with **Mute**. Only your own tile shows an affordance: a small pencil at the right end of the name row (the whole tile is its button).

## Copy

Every word earns its place.

- A label names the thing in one to three words.
- No help text unless someone would otherwise make a mistake, and then one short sentence.
- Buttons are verbs or nouns of one or two words, with no sentences or trailing ellipses except while busy.
- Errors and statuses state the result or the fix, not the process, in words a child can read.
- Same thing, same word everywhere.
