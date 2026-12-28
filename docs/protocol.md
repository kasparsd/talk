# Signaling protocol

JSON text frames over WebSocket at `/ws` (same origin as the page). This is the contract between `src/signaling.js` and the client (`client/lib/call.svelte.js`, `client/lib/admin.svelte.js`). A socket is used either for a call (`join`) or for administration (`adminLogin`), never both.

## Envelope

```
request       client → server   { "id": 1, "method": "join", "data": {…} }
response      server → client   { "id": 1, "ok": true, "data": {…} }
              server → client   { "id": 1, "ok": false, "error": { "code": "bad_password", "message": "…" } }
notification  server → client   { "method": "peerJoined", "data": {…} }
```

`data` is always an object (`{}` when empty).

Error codes: `bad_password`, `locked_out`, `room_full`, `screen_taken`, `exists`, `limit`, `bad_request`, `not_joined`, `internal`. After `bad_password`, `locked_out` or `room_full` the server closes the socket.

## Join sequence

1. `join`
2. `createTransport` for `send` and for `recv`
3. `ready` (only after the `recv` transport exists)
4. `produce` the microphone, only once the person has pressed **Mic**. Until then the client only listens and no permission is asked. A reconnect repeats step 4 if they had already turned it on once.

`connectTransport` is sent whenever mediasoup-client raises `connect` on a transport.

## Requests

| method | request data | response data |
|---|---|---|
| `join` | `{ password, room, name, face?, rejoin?, resumeToken?, pushEndpoint? }` | `{ peerId, resumeToken, routerRtpCapabilities, peers: [{ id, name, face }], pushKey, server: { version, revision } }`: `revision` is the commit the image was built from, `''` outside an image |
| `createTransport` | `{ direction: "send" \| "recv" }` | `{ id, iceParameters, iceCandidates, dtlsParameters }` |
| `connectTransport` | `{ transportId, dtlsParameters }` | `{}` |
| `ready` | `{ rtpCapabilities }` | `{}` |
| `produce` | `{ kind, rtpParameters, source: "mic" \| "cam" \| "screen", paused }` | `{ producerId }` |
| `pauseProducer` | `{ producerId }` | `{}` |
| `resumeProducer` | `{ producerId }` | `{}` |
| `closeProducer` | `{ producerId }` | `{}` |
| `pauseConsumer` | `{ consumerId }` (own incoming media only) | `{}` |
| `resumeConsumer` | `{ consumerId, low? }` | `{}` |
| `cameraScore` | `{}` | `{ score }`: how well the server receives this person's camera, 0 to 10, or `null` without one |
| `restartIce` | `{ transportId }` | `{ iceParameters }` |

- `peers` in the `join` response lists the others, not yourself.
- `room`: trimmed, lowercased, `^[a-z0-9-]{1,32}$`. `name`: trimmed, 1–20 characters, no control characters.
- An unknown room and a wrong password both answer `bad_password`, so room names are not revealed.
- `password` is trimmed and lowercased before comparison.
- `source` `mic` requires kind `audio`; `cam` and `screen` require kind `video`.
- `paused: true` on `produce` starts the producer paused (mic muted while reconnecting).

## Notifications

| method | data |
|---|---|
| `peerJoined` | `{ id, name, face, rejoin }` |
| `peerLeft` | `{ id }` |
| `newConsumer` | `{ peerId, consumerId, producerId, kind, source, rtpParameters, paused }` |
| `consumerClosed` | `{ consumerId }` |
| `consumerPaused` | `{ consumerId }` |
| `consumerResumed` | `{ consumerId }` |
| `activeSpeaker` | `{ peerId, speakers? }` (`null` when nobody is talking) |

Consumers are created paused on the server. The listener resumes selected voices and visible video. Repeating `resumeConsumer` with `low: true` selects the lowest simulcast layer. Omitting it requests normal quality. A hidden tab without picture-in-picture leaves new video paused and sends `pauseConsumer` for existing video. It resumes these subscriptions on return subject to the current audio loss limits. `paused` in `newConsumer` says whether the **sender** is muted.

`newConsumer` for existing producers follows the `ready` response. A client handles notifications in the order received, so `consumerClosed` can never overtake its `newConsumer`.

## Liveness

An unknown method answers with an error. The client relies on this: it sends `ping` after returning to the foreground, and any reply means the socket is alive.

## Muting someone else

`mutePeer` `{ peerId }` → `{}`. Needs a joined socket and a target in the same room other than the caller. The server pauses the target's mic producer (others get the usual `consumerPaused`) and sends the target the notification `mutedBy` `{ peerId, name }` of the caller; the target's client turns its mic off and says who did it. No mic, or already paused: success, and no `mutedBy`. There is no way to unmute another person.

## Screen sharing

A shared screen is a producer with source `screen`, forwarded like the camera; no system sound is sent. A room has at most one: `produce` answers `screen_taken` while someone else in the room has one. `closeProducer`, leaving and disconnecting free it. Who is sharing follows from `newConsumer` with source `screen`, and `consumerClosed` ends it.

`stopShare` `{ peerId }` → `{}`. Needs a joined socket and a target in the same room other than the caller. The server closes the target's screen producer (the others get `consumerClosed`) and sends the target the notification `shareStopped` `{ peerId, name }` of the caller; the target's client ends its capture and says who did it. Not sharing: success, and no `shareStopped`. Nobody can start a share for someone else.

A client whose capture is still running produces it again after a reconnect. Its own dead connection may hold the share until the server notices, so it retries `screen_taken` for up to a minute, then gives up.

## Renaming

`rename` `{ name, face }` → `{ name, face }`. `face` (0 to 8, default 0) is which of the faces drawn from the name the person picked; `join` takes it too, and `peers` and `peerJoined` carry it. Needs a joined socket; `name` is validated and normalised as in `join`, and the response carries the stored value. Everyone else in the room gets the notification `peerRenamed` `{ peerId, name, face }`. Renaming notifies no absent device.

## Notifications for absent people

| method | request data | response data |
|---|---|---|
| `subscribe` | `{ subscription: { endpoint, keys: { p256dh, auth } } }` | `{}` |
| `unsubscribe` | `{ endpoint }` | `{}` |

- Both need a joined socket and act on that room only. `subscribe` is idempotent per endpoint and room; the client repeats it each time it opens a room with notifications on.
- `pushKey` is the server's VAPID public key (base64url), for `pushManager.subscribe`.
- The private `resumeToken` rotates at each join. An automatic retry can replace a still-connected socket only after authenticating with the same room and password and presenting its token. Keep it in memory in the joining tab. A missing or stale token receives ordinary room admission checks.
- `rejoin: true` marks an automatic reconnect, which notifies nobody: no push is sent, and `peerJoined` carries the flag so clients in the room stay quiet. `pushEndpoint` tells the server which device is in the room, so it is not notified while there; `subscribe` does the same.
- `endpoint` must be an HTTPS URL of a known push service (`fcm.googleapis.com`, `*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com`), at most 1000 characters. Otherwise `bad_request`. A full room list answers `limit`.
- The push payload is JSON: `{ "room": "cousins", "name": "Anna" }`.

## Administration

| method | request data | response data |
|---|---|---|
| `adminLogin` | `{ password }` | `{ rooms, stats }` |
| `adminRooms` | `{}` | `{ rooms, stats }` |
| `suggest` | `{}` | `{ room, password }` |
| `createRoom` | `{ room, password? }` | `{ rooms, stats }` |
| `deleteRoom` | `{ room }` | `{ rooms, stats }` |
| `addPassword` | `{ room, label, password? }` | `{ rooms, stats }` |
| `removePassword` | `{ room, passwordId }` | `{ rooms, stats }` |

```
rooms: [{ name, people: ["Anna"], passwords: [{ id, label, password }] }]
```

- `stats` contains the same aggregate numbers as [the monitoring endpoints](deployment.md#monitoring), even when external monitoring is disabled.
- Rooms are sorted by name. `people` are those in the call now; the admin page polls `adminRooms` every 5 s.
- `adminLogin` takes the password exactly as typed. A wrong one answers `bad_password`; `locked_out` after 5. Both close the socket. Every other method here answers `not_joined` before it.
- `suggest` offers values for a new room: a name of two words that no room has, and a password as the server generates them. Nothing is stored or reserved. The admin page also fills the add-password row with that `password`.
- `createRoom` also makes a first password labelled `Family`, from `password` if given (same rules as `addPassword`). An existing name answers `exists`.
- `label`: trimmed, 1–30 characters, no control characters.
- `password` in `addPassword`: trimmed, lowercased, 8–64 characters, no control characters. Omitted: the server generates one as `word-word-word-NN`. A password already on that room answers `exists`.
- At most 50 rooms and 20 passwords per room; beyond that `limit`. Unknown room or id answers `bad_request`.
- `deleteRoom` and `removePassword` close the sockets of people who joined that way (close code 4001). Their client reconnects, gets `bad_password` and returns to the join screen.

## Edge cases

- Every call request except `join` answers `not_joined` before joining.
- A repeated `join`, `ready`, `connectTransport`, or a second transport per direction answers `bad_request`. `ready` needs the `recv` transport; `produce` needs `send`.
- Unknown ids answer `bad_request`. This is normal when a producer disappears just before `resumeConsumer` arrives, so the client ignores it.
- When someone leaves, `peerLeft` arrives before their `consumerClosed`.
- A binary frame, invalid JSON or a missing integer `id` closes the socket (1008).
- `activeSpeaker` includes up to four current speakers in descending volume order and repeats while someone talks and is not replayed to new joiners.

## Reconnect

A returning tab can reclaim its place but rebuilds its media transports. When the socket closes, or a transport fails and ICE restart does not recover it, the client discards all media objects and runs the join sequence again, with backoff (1, 2, 4, 8 s, then every 8 s). It keeps mute and camera state. It stops on `bad_password`. A first join also stops on `locked_out`, `room_full` and `bad_request`; a reconnect keeps retrying through those, because a stale copy of the person may still hold the place.
