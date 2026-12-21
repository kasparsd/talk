---
"talk": patch
---

The Docker image is smaller and reuses the media worker across unrelated dependency updates. Talk now writes structured JSON logs. The updated Compose file rotates logs at 10 MiB and keeps three files.
