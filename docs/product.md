# Product

## Problem

Cousins in different homes want to hear (and sometimes see) each other while playing Minecraft or other games. A parent wants to host this on their own server, with no user accounts, ads, strangers or third-party services.

## Users

- **Kids** open a link, type a name and press one button.
- **The parent** (admin) runs one Node.js process, opens one extra port, and manages rooms in the browser.

## In scope

- Voice chat in named rooms, up to 8 people each.
- Two steps in: **Open room** shows and plays who is there; **Join call** is what asks for the microphone. Until then you are visible to others as muted, so nobody listens unseen.
- Optional camera, **off by default** (privacy, and CPU for the game).
- Mute, camera on/off, leave.
- Shows who is talking.
- Admin page, protected by the admin password: list rooms and who is in them, create and delete rooms, add and revoke join passwords, copy invite links.
- Invite link (`/room/<name>#<password>`) that carries the room and a join password.
- Automatic reconnect after network drops and server restarts.
- Current Chrome, Edge, Firefox and Safari, including phones and tablets.

## Out of scope

Text chat, screen sharing, recording, file transfer, user accounts, self-service room creation, moderation tools beyond revoking a password, a database, native apps, multi-server scaling. Each adds surface area that the use case does not need. Recording is deliberately absent because the users are children.

## Trust model

The **admin password** controls which rooms exist. Each room has one or more **join passwords**; anyone holding one can enter that room, so share it like a house key. Give each household its own, and remove it to shut that household out, including anyone on the call with it. Names are not verified.

Media is encrypted in transit (DTLS-SRTP). The server forwards it and could decrypt it, so it is **not** end-to-end encrypted: trust rests on you owning the server.

## Success criteria

- A 7-year-old can join from a link without help.
- Audio keeps working while the browser is in the background behind a game.
- Setup on a fresh Linux server takes minutes: install, set two settings, open a port.
