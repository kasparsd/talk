# Product

## Problem

Cousins in different homes want to hear (and sometimes see) each other while playing Minecraft or other games. A parent wants to host this on their own server, with no user accounts, ads, strangers or third-party services (the one exception is opt-in notifications, below).

## Users

- **Kids** open a link, type a name and press one button.
- **The parent** (admin) runs one Node.js process, opens one extra port, and manages rooms in the browser.

## In scope

- Voice chat in named rooms, up to 8 people each.
- A short chime when someone comes or goes, rising or falling, so it is noticed from inside a game. No setting: the device volume is enough.
- Two steps in: **Join room** shows and plays who is there, with the mic off; tapping **Mic** is what asks for the microphone. Until then you are visible to others as muted, so nobody listens unseen.
- Optional camera, **off by default** (privacy, and CPU for the game).
- Mute, camera on/off, leave.
- Screen sharing from computers, one person at a time; phones and tablets can watch. No system sound, nothing recorded.
- Anyone can mute another person or stop their screen share; nobody can turn another person's mic, camera or screen on.
- **Small window** puts the active speaker (you, while alone) in a picture-in-picture window where the browser can; an experiment; on iOS the window has been seen to work with audio only and to change face with the speaker.
- Grid or active-speaker view. `/?mock=8` shows a pretend room for trying the screens.
- English and Latvian, following the browser until someone picks one.
- People can rename themselves without leaving.
- A safety net against echo and howling: a device that hears itself mutes its own mic and says why.
- Shows who is talking.
- A new room comes with a suggested name and password made of everyday words, so sharing the invite link is the easy path and nothing has to be invented.
- Everyone without their camera on shows as an animal, robot or pixel head drawn from their name, so people are told apart at a glance.
- Admin page, protected by the admin password: list rooms and who is in them, create and delete rooms, add and revoke join passwords, copy invite links.
- Invite link (`/room/<name>#<password>`) that carries the room and a join password.
- An invite link asks only for a name. A room dropdown returns to rooms this device has joined.
- Installable to the home screen, with opt-in notifications per room, offered to whoever is waiting alone: a notification when someone enters. While away it goes through the browser vendor's push service, encrypted to the device; while in the call with another window in front, the page shows it itself.
- Link previews that name the app, never a room or password.
- Automatic reconnect after network drops and server restarts.
- Voice takes priority. Hidden tabs stop receiving video unless a small window is open. If sound keeps breaking up, Talk can hide incoming cameras on that device. The person can show them again.
- The admin can check server status. Optional read-only monitoring reports aggregate counts without identifying rooms or people.
- Current Chrome, Edge, Firefox and Safari, including phones and tablets.

## Out of scope

Text chat, recording, file transfer, user accounts, self-service room creation, moderation tools beyond revoking a password, a database, native apps, multi-server scaling. Each adds surface area that the use case does not need. Recording is deliberately absent because the users are children.

## Trust model

The **admin password** controls which rooms exist. Each room has one or more **join passwords**; anyone holding one can enter that room, so share it like a house key. Give each household its own, and remove it to shut that household out, including anyone on the call with it. Names are not verified.

Media is encrypted in transit (DTLS-SRTP). The server forwards it and could decrypt it, so it is **not** end-to-end encrypted: trust rests on you owning the server.

## Success criteria

- A 7-year-old can join from a link without help.
- Audio keeps working while the browser is in the background behind a game.
- Setup on a fresh Linux server takes minutes: install, set two settings, open a port.
