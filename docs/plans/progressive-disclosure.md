# Progressive disclosure plan

A UX audit of every screen and state a child or parent meets, with proposals for what to show, collapse, hide or remove.
Nothing here weakens private rooms: join passwords stay required, server-checked and per room; only their presentation changes.
Line numbers refer to the working tree on 2026-12-21.

## Goals and principles

- A child opens a link, types (or confirms) a name and presses one button. Everything else is already decided or one tap away.
- One obvious primary action per screen, labelled with its outcome ("Join falcon-eagle", not "Join room") and followed by a one-line hint of what happens next.
- **Resolved inputs collapse into a quiet summary but stay editable.** The link might be wrong, so a summary always has a "Change" affordance, and a server rejection auto-expands it with a clear message.
- Show state, not machinery: "Waiting for someone — share this link" beats an empty grid.
- Every error names its cause as far as the privacy model allows and offers one recovery action.
- Ask for a permission only at the moment it is needed, after saying why.
- Remove before hiding: anything that does not help a child in a call (Performance, Manage rooms, Test) leaves the child's path.
- Keep within docs/ui.md: no decoration, one filled button, copy of one to three words per label, both languages for every string.

## Walkthrough method and coverage

Isolated server on port 3100 (own data dir, own RTC port, existing `dist/` build), browser pane with two tabs standing in for two people, mobile preset 375×812 for the call and join screens, `/?mock=4` for a pretend room.
The browser language was Latvian at first; flows were walked in English and Latvian.
Headless media is blocked in the pane, so mic and camera hit the "denied" path, not the "granted" path (see the last section).

## Interaction inventory

### Flow A — Parent creates a room and shares it (`/admin`)

| Step | Current UI | Issues | Proposed |
|---|---|---|---|
| Open `/admin` | Admin password field, **Log in**, **Back** link (AdminScreen.svelte) | Fine. | Keep. Remember the session in memory only. |
| Rooms page | `Rooms` heading, collapsed **Server status**, then the full **New room** form (name and password prefilled), **Suggest others**, **Create**, then rooms below | The page opens on the creation form; existing rooms (what a parent mostly wants) sit below the fold on a phone. Two prefilled fields look like two questions. The prefilled room name is the first thing a parent could accidentally hand out. | When rooms exist, list rooms first and collapse creation into one **New room** button that expands the form. With no rooms, show the form open. Collapse the password into the summary "Password: breeze-yellow-robin-46 · Change". Keep **Suggest others** inside the expanded form as **Suggest another**. |
| Press **Create** | Room appears as an open `details` with the Family password and **Copy link**; the form keeps showing a new suggestion | Nothing says "done, now send this". The form still offers another room. | Show a result card: "falcon-eagle is ready" with one primary **Copy invite link** and the hint "Send it to your family. It already contains the password." Demote the add-password row and **Delete room** into a "More" disclosure. |
| Press **Copy link** | Success is a pill; in the pane the clipboard was blocked and the fallback card showed a link under a red "Couldn't copy the link" (CopyResult.svelte) | The fallback is correct but styled as an error; label "Copy link" does not say what is copied or that it carries the password. | Label **Copy invite link**. Fallback is a notice (accent), not a problem (red): "Press and hold to copy". Pill text: "Invite link copied. It includes the password." |
| Several passwords per room | Per-password row: label, password in plain text, **Copy link**, **Remove**; add row: **Label**, **Password** (suggested), **Add** | Plain-text passwords are always on screen. "Family" is the label of a password, which reads as a household. | Hide the password text behind **Show** per row (the link is the normal way to share). Rename add row to **Invite another household** with label "Who is it for?". |
| Remove a password | In-place question "Remove Family?" with **Cancel** / red **Remove** | Does not say that people using it are disconnected now. Observed: both people in the room were dropped to the join form. | "Remove Family? Leo and Mia will be disconnected." (the people list is already on the page). |
| Delete room | Same in-place question | Same. | Same wording, with who is inside. |
| Server status | Collapsed `details` | Good. | Keep. |

### Flow B — Kid opens a share link with the password included

| Step | Current UI | Issues | Proposed |
|---|---|---|---|
| Open `/room/falcon-eagle#password` | Title "Join falcon-eagle", **Name** (focused if empty), **Join room**, quiet link **Use another room or password**; the password is removed from the address bar (settings.js:73) | Already the best screen in the app. Gaps: the page never says the room is private or that a password was applied, so a kid who is shown a different screen later (flow C) has no model of it. The button does not name the room. A remembered name is prefilled but not focused, so Enter does nothing until a click (observed). The link is a text link, not a control. | Heading "falcon-eagle" with a quiet line "Private room · password from link · **Change**". Button **Join falcon-eagle**. Focus the Join button when the name is remembered. Hint under the button: "You join with your mic off." |
| Press **Change** (today: **Use another room or password**) | The whole form appears; heading flips to "Talk"; room focused; password masked with no way to see it; **Manage rooms** link appears (JoinScreen.svelte:78-96) | Heading flips; the child is thrown out of context. Masked password cannot be compared with what a parent says out loud. "Manage rooms" is admin machinery on a child's screen. | Expand only the password field in place under the summary, with **Show**. A separate quiet **Join a different room** link opens the room field. Move **Manage rooms** off the child's join screen (see open questions). |
| Press Join | The call screen replaces the page; status text and connecting banner appear only on slow joins | Fine. | Button shows "Joining falcon-eagle…" (busy label already in ui.md). |

### Flow C — Wrong, missing or revoked password

| Step | Current UI | Issues | Proposed |
|---|---|---|---|
| Link with a wrong password, press Join | Full form opens, password masked and in the error state, card "Wrong room or password / Ask a grown-up to check them." Heading says "Talk"; **Manage rooms** link shown | Correct and secure (the server must not reveal which part was wrong). But the copy blames "room or password" for what is nearly always a bad link, the masked field hides a visible typo, and the child gets no next step they can do alone. | Keep the same server answer. Re-expand only the password summary, now open with the card: "That password did not work. Check the link you were sent, or ask a grown-up for a new one." Show the field unmasked by default when it came from a link. Keep the room name in the heading. |
| Link with no password and none remembered | Full form, room prefilled, password empty, heading "Talk"; submit gives "No password / Ask a grown-up for it." | Nothing says why a password is needed. | Heading "falcon-eagle"; summary "Private room · needs a password"; password field open with hint "It is in the link you were sent." |
| Remembered password is stale | Falls through to the full form (App.svelte:43-50) | Same as the wrong-password case. | Same proposal; additionally say "Your saved password stopped working". |
| Typed room name with caps and a space ("Falcon Eagle") | Accepted and cleaned to `falcon-eagle` | The field still shows "Falcon Eagle" afterwards, so a later error looks like a typo in a correct value. | Write the cleaned value back into the field on submit. |
| Too many wrong tries | `lockedOut`: "Too many wrong passwords / Wait one minute, then try again." (i18n:26) | Not exercised in the pane (it would lock the shared IP). The button stays active during the wait. | Disable the button with a visible "Try again in 60 s" countdown. |
| Room full | `roomFull`: "This room is full / Try again later." | Not exercised. | Add **Try again** as a button that re-submits. |
| Revoked while in the call | Both browsers were returned to the full form with the same "Wrong room or password" card | A child who was removed is told they typed something wrong. | Distinguish "was in the call, now rejected" client-side: "You were removed from falcon-eagle. Ask a grown-up for a new link." No server change is needed: the client knows it had `status === 'connected'`. |

### Flow D — Kid types a room manually

| Step | Current UI | Issues | Proposed |
|---|---|---|---|
| Open `/` with nothing remembered | "Talk", **Name**, **Room**, **Password**, **Join room**, quiet **Manage rooms** link. No help text. | Three empty fields and no hint where the room and password come from. A first-time kid cannot tell which is which. | Heading "Join a room". Fields: **Your name**, **Room name**, **Password** Button stays **Join room** until the room is typed, then **Join <room>**. |
| Returning visit | `/` with a remembered room and password skips to the short form (JoinScreen.svelte:12) | Good. The remembered case is indistinguishable from a link, so a kid cannot tell "last time's room" from "this link's room". | Summary line "Last room · falcon-eagle" with **Change**, and the same collapsed password summary. |
| Recent rooms | Only reachable from the call-screen dropdown (CallScreen.svelte:70) | A kid who left cannot pick another known room from the join screen. | Under the button, a short **Your rooms** list (max 3) of recent rooms, each one tap to fill. Hide it when there is only the current one. |
| Language | The browser's Latvian was used on first load; the gear is the only way to change it | Fine, but the admin suggestions are English words in a Latvian UI (see the locale-passwords section). | — |

### Flow E — In the call

| Step | Current UI | Issues | Proposed |
|---|---|---|---|
| Arrive alone | One tile (you, muted icon), top bar: room dropdown, invite icon, Grid/Speaker icons, gear; dock: **Mic off**, **Camera off**, **Share screen**, **Leave** | An empty page with no statement of what is happening or what to do. Three icon-only buttons in the bar. The mic is off and nothing says you are not heard. | A single quiet line above the tiles: "Waiting for someone to join. Send them the invite link." with **Copy invite link** as its one button. Disappears when anyone arrives. Add "Mic is off — others can't hear you" as the line shown once next to the dock, cleared at first Mic press. |
| Mic first press | Browser prompt, no priming. In the pane (denied): banner "Listening only / Allow the microphone in your browser, then press Mic." and **No mic** in red; the banner pushes the tiles down | Right content, no preparation before the prompt. Layout jumps. Retry is a repeat press of the same control. | Before the prompt (first time only), a one-line priming sheet on the button: "Your mic is only on while this says **Mic on**." Keep the banner but reserve its space and add **Try again**. |
| Camera first press | Browser prompt; in the pane a red card "Camera is off / Allow the camera…" | Same. | Same priming ("Others can see you only while this says Camera on"). |
| Someone joins / leaves | Tile appears or disappears; a chime (sounds.js) | No visual cue; in the pane the other tab's join was silent on screen. | A status pill "Leo joined" / "Leo left" for 3 s (the `.pill` component already exists), sounds unchanged. |
| Invite | Icon-only button, label only in the tooltip (CallScreen.svelte:214) | A child cannot tell it from "add person". Copying the invite also copies the password (intended). | Keep the icon; add a visible word on wide screens ("Invite"); move to the waiting line when alone. |
| View toggle | Two icon buttons Grid / Speaker | Rarely needed; two permanent controls. | Collapse into the gear (Settings → View) and default to Grid. Auto-switch to Speaker on a screen share (already happens). |
| Rename | Pencil on own tile opens "Change name" with nine faces, **Save**, **Cancel** | Good. | Keep. |
| Settings (gear) | Language, Notifications (**Notify blocked** in the pane), a **Performance** `details` | **Performance** is a developer tool in a child's popover. "Notify blocked" is a disabled-looking button with no recovery text until pressed. | Move Performance behind a long press or a `?debug` query. Show Notifications only when it can work; when blocked, one line "Allowed in browser settings". |
| Mic and camera labels | **Mic on/off**, **No mic**, **Camera on/off** | Good (docs/ui.md). Latvian "Mikrofons izslēgts" wraps to two lines. | Keep; check the Latvian wrap on narrow screens. |
| Share screen | Shown only where possible; disabled while someone else shares | The disabled state gives no reason. | "Someone is sharing" as the disabled label. |
| Leave | **Leave** returns to "Join falcon-eagle" with the name filled | Fine, no confirmation, loses nothing. No "you left" message, no way back to another room except the join form. | After leaving, show "You left falcon-eagle" above the join form with **Join again** as the primary button and **Other rooms** listing recent rooms. |
| Other room / switch | Dropdown in the top bar with other joined rooms and "Another room" | A select in the bar is a hidden entry to a second screen. | Keep for people with more than one remembered room; hide the control (show the room name as text) when there is only one. |
| Mobile 375 px | Bar stays one row; controls wrap two by two; names cut with an ellipsis | Fine. | Keep. |

### Flow F — Rejoin and back to home

| Step | Current UI | Issues | Proposed |
|---|---|---|---|
| Leave, then Join again | Same short form, one press | Good. | See Flow E. |
| Reload inside a call | URL is `/room/<name>` without the password; the password comes from storage (App.svelte:37) | Works only while storage lasts; private windows get the full form. | The join screen's "password missing" path above covers it. |
| Different room | "Another room" in the dropdown clears room and password (App.svelte:53) and shows the full form with the heading "Talk" | OK. | Heading "Join a room". |

### Flow G — Errors and reconnect

| State | Current UI | Issues | Proposed |
|---|---|---|---|
| Server stopped (observed) | Banner "Connection lost. It comes back by itself." (info style). Other tiles vanish; controls still work | Good. Other people disappearing looks like they all left. | Keep the banner, dim the tiles instead of removing them while reconnecting. Add the time of the retry ("Trying again…"). |
| Server back | The banner disappears silently; the room refills | Good. | Pill "Back online" for 2 s. |
| First connect slow | "Not connected yet." | Terse. | "Connecting to falcon-eagle…". |
| No sound (autoplay blocked) | Notice "No sound yet" + **Tap to hear** | Good. | Keep. |
| Echo / muted by someone | Snackbar with **Unmute** | Good. | Keep. |
| Slow connection | Notice with **Show cameras** | Good. | Keep. |
| Mic or camera denied, missing, busy | Messages exist for each case (i18n:55-63) | Only the denied case was exercised. | Keep copy; add **Try again** (see Flow E). |
| HTTP, not HTTPS | `needHttps`: "Ask a grown-up to open this page with an https:// address." | Not exercised. | Keep. |
| Notifications | Opt-in in Settings; iOS gets "add to Home Screen" advice | Not exercised (blocked in the pane). | Keep; see Settings above. |

## Where complexity is hidden

| Concern | Visible by default | Hidden behind | How security is preserved |
|---|---|---|---|
| Join password | A one-line summary "Private room · password from link" (or "needs a password") | **Change** expands an editable field (unmasked when it came from a link); auto-expands with the message on `bad_password`, `locked_out`, a stale saved password or a revoke | Unchanged server check: same password per room, trimmed and lowercased, 5 tries then 1 minute lockout (protocol.md:46,117). The hash fragment is still stripped from the URL (settings.js:73). Unknown room and wrong password keep answering the same code, so nothing new is revealed. The client never skips sending the password. |
| Room name | Part of the summary and button ("Join falcon-eagle") | **Join a different room** | Names are not secrets (protocol.md:45), so showing them leaks nothing. |
| Sharing | One **Copy invite link** where the parent already is (rooms list, waiting line) | Per-household passwords and plain-text password under **More** and **Show** | The link carries the password in the fragment; fragments are not sent to the server or logged by nginx. Copy wording says the link includes the password. |
| Device permissions | Mic and Camera, off by default | A one-line priming before the first prompt; retry under the error banner | Voice still requires an explicit press (product.md). Nobody listens unseen. |
| Settings | Language | Notifications (only when supported), View, Performance (debug) | — |
| Admin | Rooms and **Copy invite link** | Create form, add-password, delete, status | Admin password unchanged; admin link never shown to children (see open questions). |
| Errors | One card, one next action | Technical detail stays in the console | Error codes are unchanged, so lockout and the existence-hiding behaviour are unchanged. |

## Locale-aware generated passwords (product-owner addition)

**Idea.** `generatePassword` (src/store.js:52) draws three distinct words from one English list (~235 words) and adds two digits.
The admin screen and the join form are Latvian for a Latvian parent, but the suggestions (`bread-garden-mango-41`, `falcon-eagle`) are English words, which a Latvian child dictating or typing from a spoken message handles poorly.
The proposal is to draw join passwords from a word list in the language of the admin creating the room.
Because the prefilled room name is also drawn from the same list and appears in the URL path, this plan keeps room names on the existing English ASCII list and changes passwords only (see open questions on whether room names should also be suggested less predictably).

**Facts this builds on.**

- `suggest` runs on the server (docs/protocol.md:105,118; src/signaling.js:263), so it needs a `locale` parameter.
- Passwords are trimmed and lowercased before hashing (src/store.js:41,148; docs/protocol.md:46) and are 8–64 characters.
- The server limits guessing to 5 wrong tries per IP, then a 1-minute lockout, so the entropy bar is "no weaker than today", not "strong offline".
- Room names are not secrets and sit in the URL path, so they stay `^[a-z0-9-]{1,32}$` (src/store.js:11).

**Entropy per locale.** Today: 3 distinct words from ~235 → log2(235·234·233) ≈ 23.6 bits, plus two digits (90 values) ≈ 6.5 bits, so roughly 30 bits. The same holds for any locale only if the list is at least as large after folding:

- Keep the word count at three and require **at least 235 distinct entries** in each locale list; a list of 200 loses about 1.7 bits, 300 gains about 1.1.
- Alternative: a smaller list and four words. Because digits are cheap to type, 4 words from 100 entries is 26.5 bits, so would need 5 digits; prefer the bigger list.
- Fold collisions count against the list: if the list is stored with diacritics and compared folded, `māja` and `maja` are one word. Deduplicate after folding.

**List rules.** Short (3–7 letters), concrete, kid-safe **nominative singular nouns** (animals, food, nature, objects), so a sentence like "mellene-kaza-ezers-41" is spoken as a list of things and never needs declining (the same rule as docs/ui.md "avoid wording that would need declining"). No words with double meanings, bodily or unkind readings, brand names, or words that look like another word with one letter changed. Have a native speaker for each locale review the list; this is also what keeps the list distinct from the English one for the cross-language case below.

**Diacritics (Latvian ā č ē ģ ī ķ ļ ņ š ū ž).** There are two ways; choose with the product owner.

1. **Avoid them in the list.** Entropy is exactly as computed above and the typing story is the same as today. Cost: fewer natural words (many common Latvian nouns carry a diacritic), so reaching 235 words takes effort.
2. **Allow them, fold and NFC-normalise on comparison.** Store the generated password with its diacritics for display; on both create and join, normalise `NFC`, lowercase and then fold to ASCII (`ā→a`, `č→c`, …) before hashing. A kid without a Latvian keyboard can type `maja`; one with the keyboard can type `māja`; both work. The effect on entropy: folding is lossy, so the password space is the set of folded words, i.e. the list size **after** dedup. It does not reduce the entropy below the calculation above as long as the list is deduplicated after folding. It also widens what a password match accepts (`māja` and `maja` are the same secret), which is the intent, but it must be applied consistently in one function used by `addPassword`, `createRoom` and the join check (`normalizePassword`, src/store.js:41). Existing English passwords are unaffected (ASCII folds to itself). This also needs a `passwordText` length check on the folded value.

   Folding must happen **on the server** (the client sends what was typed), so the join check stays the single source of truth.

**Where passwords are shown.** Display the diacritic form in the admin list and share the link with the **folded** form in the fragment (`/room/<name>#maja-...`): fragments are percent-encoded (settings.js:84), and an unencoded ASCII link is more robust in chat apps and survives copy-paste. The join form shows the folded form in its "Change" field. (A new UX cost: the parent reads `māja` but the child sees `maja`.)

**Interaction with the collapsed "password from link" summary.**

- The summary says "Private room · password from link · **Change**". When the child expands it, the field should show the folded form; the hint "Letters like ā can be typed as a" appears only for locales that need it (Latvian).
- A language switch on the **join** screen does not change an existing password; only the **admin** language (the language of the browser that presses *Suggest*) picks the list. Say so in the admin form: nothing visible, no label, just consistent behaviour.
- Mixed families: a parent's browser language picks the list for the whole room. A child with a different language still sees the folded text from the link and never needs a keyboard switch.

**Protocol and code changes (for planning only).**

- `suggest` takes `{ locale?: 'en' | 'lv' }`, unknown values fall back to `en`; the response is unchanged. Document in docs/protocol.md.
- `WORDS` in src/store.js becomes a map of locale to list; room names stay on `en`.
- One `foldPassword` helper replaces `normalizePassword`; used for both storing and comparing.
- A unit test per list: size ≥ 235 after folding, no duplicates, all entries match the safe pattern, none collide across `en` and `lv` after folding (so a password from one is never a valid word of the other by accident).
- New locales are added by adding a list with the same minimum size; the product doc says what that means for entropy.

**Open questions specific to this section** are listed under Open questions (7–10).

## Prioritised todo list

Order is by impact for a child, then effort. S ≈ under an hour, M ≈ a few hours, L ≈ a day or more.

- [x] **1. Collapse the join password into an editable summary (S–M).** `client/components/JoinScreen.svelte` (`full`, `reveal`, lines 12–96), `client/lib/i18n.svelte.js`. Show "Private room · password from link · Change" with an inline expander; keep the room in the heading; auto-expand on `bad_password`, `locked_out`, stale saved password; unmask when it came from a link; button "Join <room>".
- [x] **2. Waiting state in an empty room (S).** `client/components/CallScreen.svelte` (render when `call.peers.length === 0`). Line "Waiting for someone to join. Send them the invite link." with one **Copy invite link**; join/leave pills "Leo joined" / "Leo left".
- [x] **3. Say what the removed person meets (S).** `client/App.svelte:43-50`, `JoinScreen.svelte`. Remember that the call was connected and show "You were removed from <room>. Ask a grown-up for a new link." Write cleaned room names back into the field.
- [x] **4. Better wrong/missing-password copy and next step (S).** `client/lib/i18n.svelte.js` (`wrongJoin`, `noPassword`), both languages. Blame the link, not the child; mention where the password is.
- [ ] **5. Locale-aware password words (M).** `src/store.js` (`WORDS`, `generatePassword`, `normalizePassword`), `src/signaling.js` (`suggest`), `client/lib/admin.svelte.js`, `docs/protocol.md`, tests. See the section above; depends on decisions in open questions 7–9.
- [ ] **6. Admin: rooms first, create behind a button, result card after create (M).** `client/components/AdminScreen.svelte`, `AdminRoom.svelte`. **Copy invite link** wording; plain-text passwords behind **Show**; add-password and **Delete room** under **More**; revoke and delete confirmations name who is inside.
- [ ] **7. Permission priming and retry (S–M).** `CallScreen.svelte`, `client/lib/call.svelte.js`. One line before the first mic or camera prompt; **Try again** in the problem banner; reserve the banner space to avoid the layout jump.
- [ ] **8. After leaving: "You left <room>" with Join again and recent rooms (S).** `JoinScreen.svelte`, `App.svelte`, `client/lib/settings.js` (`recentRooms`).
- [ ] **9. Join screen for a first-time kid typing a room (S).** `JoinScreen.svelte`. Heading "Join a room", one-line hint where the values are, button names the room once typed.
- [ ] **10. Take developer controls out of the child's way (S).** `client/components/CallScreen.svelte` (the Performance panel is rendered there, inside the settings `extra` snippet, not in `Settings.svelte`), `Performance.svelte`: Performance behind `?debug`. Move **Manage rooms** off the join screen (see open question 3). View toggle into Settings.
- [ ] **11. Focus the Join button when a name is remembered (S).** `JoinScreen.svelte` (`focusIfUnknown`): Enter should join; today nothing is focused.
- [ ] **12. Reconnect polish (S).** `CallScreen.svelte`: dim, do not remove, tiles while reconnecting; "Back online" pill; "Connecting to <room>…".
- [ ] **13. Lockout countdown and **Try again** on room-full (S).** `JoinScreen.svelte`.
- [ ] **14. Hide single-room dropdown and explain a disabled Share (S).** `CallScreen.svelte`.
- [ ] **15. Docs and release.** Update docs/ui.md (Join, Admin, Call sections), docs/protocol.md (`suggest` locale), docs/product.md if features are removed, add a release note in docs/releases.md, and delete this plan when done (AGENTS.md).

Progress on todos 1–4: the join screen collapses a known room's password behind a quiet summary with **Change** (opening by itself on a missing, wrong, locked-out or removed state), the empty call shows a waiting notice with **Copy invite link** and joined/left pills, a password that worked in this call and is then rejected shows "You were taken out of this room" (client-side only; the server still answers `bad_password`), the copy is clearer, and the typed room is written back cleaned.
Deliberately left out, as they belong to later todos: the "You join with your mic off" hint, the lockout countdown (13), recent rooms on the join screen (8) and moving Manage rooms (10).

## Open questions for the product owner

1. Should the join screen keep any way to reach `/admin`? A parent can bookmark it; removing the link (the plan proposes this) also removes a child-visible hint that admin exists.
2. Is the admin session allowed to remember the admin password on the device, so a parent does not retype it?
3. Should the invite link carry the password at all for rooms shared in a family chat, or should the link stay as it is today? The plan assumes yes: it is the "one step" join.
4. Is the "removed" explanation acceptable to say out loud, or should a revoked child see the same generic message as a typo? (The server answers `bad_password` either way; only the client's memory of "I was in the call" differs.)
5. Do we want one **Your rooms** list on the join screen for a child on a shared family tablet, given it exposes room names to whoever uses that device?
6. Should the Performance tools stay on every call's settings, or move behind a debug flag?
7. **Locale lists:** avoid diacritics (simpler, smaller pool) or fold them (nicer words, one shared helper)? Who reviews each language's list for kid-safety?
8. Should the password language follow the admin's browser language, or a per-room setting the parent can change?
9. Do we also drop digits when the list is larger (for example 4 words ≈ 31 bits from ~235 words and no digits), or keep "three words and two digits" for continuity?
10. Should room name suggestions stay English and predictable, or also be localised or randomised? The room name is not a secret and the password protects the room, but a name made of two common words is easy to guess, so an attacker spends all of the five tries per minute on passwords rather than on finding rooms.
11. Is the priming line before the mic prompt acceptable copy for children, or should it be a picture?

## What could not be verified, and why

- **Real mic and camera.** The browser pane blocks capture, so only the denied path (banner and red button) was seen. Not seen: the granted state, the speaking border, mouth animation, camera tiles, echo mute, **Share screen**, **Small window**, slow-connection and no-sound notices.
- **Notifications and install advice.** Blocked in the pane; only "Notify blocked" was seen. Push permission, **Add to Home Screen** and iOS behaviour are from the code.
- **Lockout and room-full.** Triggering the lockout would have blocked every later join from the same machine; room-full needs 8 peers. Both are from the code (i18n.svelte.js:26-27, store lockout).
- **Real two-person audio.** The two tabs saw each other's tiles and joins and leaves, but no audio flowed.
- **Latvian copy** was seen only on the join, admin and call screens; the other strings are from the code.
- **Clipboard.** Blocked in the pane; only the fallback card was seen.
- **Build.** The walkthrough used the existing `dist/` build, not the latest working-tree source, which has uncommitted changes. Behaviour was cross-checked against the source of JoinScreen, CallScreen and App.
- **Phones.** Only a 375×812 emulation of the call and join screens; no real iOS or Android browser.
