## 0.2.1 (2026-12-28)

- Talk reduces incoming video and prioritizes speakers on slow connections, restores quality automatically, and lets a reconnecting tab reclaim its place in a full room. The local performance suite now tests one slow listener alongside a healthy listener.
- Talk now also reduces incoming video when a slow connection makes voices late without losing any sound, so people no longer fall seconds behind the conversation.

## 0.2.0 (2026-12-23)

- Someone's screen share can also be stopped from their tile, where Mute is.
- The built-in server compresses JavaScript and CSS so the first visit downloads less data.
- Short landscape screens show the room name and leave more space for everyone’s names above the call controls.
- Monitor Node memory and connection failures with a ready-to-import Grafana dashboard.
- Admins can see live server status. Set a separate METRICS_TOKEN to enable read-only JSON and Prometheus endpoints. Hidden tabs save bandwidth, and Talk pauses incoming cameras when severe audio loss persists.
- Camera video adjusts to sustained outgoing bandwidth changes while preserving audio and screen sharing.
- Measure call performance in Settings and download local JSON. Server status and monitoring now include media bandwidth and worker resource usage.
- The built-in server also offers Brotli compression, so browsers that accept it download less on a first visit.
- The small window shows who joins and leaves.
- On the admin page each room is now one card: its passwords, Copy link buttons, the add form and Delete room sit inside it under the room name, and the new-room form is a card of its own above the list.
- With notifications enabled for a room, people in the call are now also notified when someone joins while Talk's window is not in front. Switching rooms during a call no longer carries the previous room's notification choice along.
- Someone waiting alone in a room is asked whether to be notified when others join.
- Talk pauses echo detection while reconnecting and releases audio resources if the detector fails to start.
- Joining is simpler: with an invite link or a remembered room you only choose a name and press Join, with a quiet "Use another room" below for the full form, which also appears by itself when the password is missing or was refused. The password's Show/Hide button sits inside the field. An empty room shows its invite link with a Copy link button, and the Invite button shows the same link at any time, and people joining or leaving show briefly. Password errors now say what to do next, including when you were taken out of a room. Switching to a remembered room, or opening an invite link, from the call joins it at once with the same name. Rooms get a little abstract shape drawn from their name, like people's faces, in the call, the join screen and the admin list. On the admin page, new rooms start from an Add a room button with an empty form and an offer to suggest a name and password, each room shows who is in it or when it was last used with a link to join it, removing a password happens at once with an Undo snack bar, and server status is always shown below the rooms. Coming back to a call in the same tab, for example from the admin page, joins it again at once, and each room remembers the name you used there. The view choice moved into Settings.
- Animal faces replace the creatures: cat, dog, rabbit, frog, fox, panda, pig, owl or bear.
- The English picture-in-picture button now says “Small window” to match “Mazais logs” in Latvian.
- Docker images now support 64-bit ARM and fix startup on AMD64. Docker automatically selects the right image for your server.
- The Performance section in Settings shows the server's version and revision, so a report says exactly which build it came from.
- Opening a bad invite no longer replaces a working room password saved on this device.
- Performance reports now wait for a full measurement interval in each scenario, even when background tabs delay sampling.
- Small window can be opened while waiting alone in a room.
- The Docker image is smaller and reuses the media worker across unrelated dependency updates. Talk now writes structured JSON logs. The updated Compose file rotates logs at 10 MiB and keeps three files.
- Text fields have less space beside their text, so more of it shows on small screens.
- Phones can no longer be dragged sideways because of a hidden part of the Small window button.
- Pick your face by tapping your own tile: three animals, three robots or three pixel heads. Everyone in the room sees your choice.
- The invite notice is shorter, with the Copy button inside the link field, tapping the link selects all of it, and it can be closed in an empty room too.
- Faces open their mouths much wider when their person is loud, and shake when they shout.
- Faces move their mouths while their person talks.
- The call says so when your video quality is lowered because of a weak connection, and Safari and Firefox now lower it too, going by how well the server receives your camera.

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

