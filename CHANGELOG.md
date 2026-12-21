## 0.1.0 (2026-12-21)

- People without a camera show as a creature face drawn from their name, instead of an initial.
- The "add to Home Screen" tip on iPhones and iPads can be dismissed with "Understood".
- First release: voice and video rooms with an admin page, per-room join passwords and a container image.
- The Float button is always there where the browser supports it, and says why when nobody else has a camera on.
- Float works without cameras: the floating window shows the face and name of whoever is talking.
- An experimental Float button keeps the video of whoever is talking in a small window over other apps, where the browser supports it.
- A short chime plays when someone joins the room, and another when someone leaves.
- Add Talk to your home screen and turn on "Notify me" to hear when someone enters a room. Invite links now ask only for a name, you can switch between rooms you have joined, and shared links show a preview. Behind nginx, add `proxy_set_header X-Forwarded-Proto $scheme;` so previews use https.
- Latvian alongside English, with a switcher at the top. You can change your name without leaving the room, and a device that hears its own echo or howl now mutes its mic and says why.
- There is no more "Join call" step: you enter a room with the mic off and are asked for the microphone when you first tap Mic.
- Tapping buttons quickly no longer zooms the page on phones and tablets. Pinch-to-zoom still works.
- "Notify me" moved into the settings menu (the gear).
- Share your screen from a computer, mute someone who is too loud by tapping their card, and choose a grid or speaker view. The call screen is cleaner, with clearer mic and camera buttons and a settings menu for the language. iPads and iPhones recover faster after switching apps.
- Cameras are square, so the floating window no longer jumps between upright and wide.
- New rooms come with a suggested name and password, and open at their invite link. Added passwords are suggested too.
- The microphone asks for voice isolation, a stronger noise filter, where the device offers it.

