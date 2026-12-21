---
"talk": minor
---

Add Talk to your home screen and turn on "Notify me" to hear when someone enters a room. Invite links now ask only for a name, you can switch between rooms you have joined, and shared links show a preview. Behind nginx, add `proxy_set_header X-Forwarded-Proto $scheme;` so previews use https.
