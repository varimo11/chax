# CHAX — notes for future sessions

CHAX is a real-time unified chat aggregator (Twitch + Kick + X) styled as a vintage
financial newswire. Vite + React + TS client, Node `ws` aggregator. `npm run dev`.

- Architecture, adapters, and design system: see `README.md`.
- **X broadcast live chat** (real Periscope chat from `x.com/i/broadcasts/{id}`):
  full flow, endpoints, frame shapes, and gotchas in `docs/x-broadcast-chat.md`.
- `main` is the frozen competition build (tag `v1.0-submission`). The X live work
  lives on branch `x-live-spike`.
