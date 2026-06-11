# CHAX — The Attention Wire

**CHAX merges live chat from Twitch, Kick, and X into one strictly chronological tape — every feed in the world, landing on one ticker.**

## THE WIRE ROOM

CHAX is styled as a vintage financial newswire desk: the room where, in 1929, every market in the world arrived clattering onto a single strip of paper. The masthead is set in engraved serif over a double-rule nameplate, everything live runs in wire-terminal mono, and a stock ticker of attention statistics rolls along the bottom — bone ink on black, broadcast clocks in two time zones, status lamps that read ON THE WIRE and WIRE DOWN. It is a broadcast instrument, not a dashboard.

## Quick start

```sh
npm i && npm run dev
```

That's everything. **Zero API keys, zero OAuth, zero configuration** — anonymous read-only protocols only. Open http://localhost:5173, type channels, press **OPEN THE WIRE**.

```sh
npm run demo
```

does the same but opens the browser pre-filled with high-traffic channels (kaicenat, xqc, jynxzi / adinross) — one click from a full wire.

The `+` beneath each input reveals up to three channel slots per platform, and full URLs paste clean: `https://www.twitch.tv/xqc` works as well as `xqc`. When a platform carries multiple channels, each row shows its channel sublabel. Once connected, the button becomes **CLOSE THE WIRE** and a `↻` appears beside it to redial every line from a clean slate.

## Architecture

A small Node aggregator (`server/`) runs one adapter per connected channel, all behind a single interface — `connect(channel)`, `disconnect()`, message and status callbacks. Every message is normalized to `{ id, platform, channel, username, userColor, text, timestamp, emotes }` and broadcast over one WebSocket to the client, which batches renders (100ms flush), sorts on insert, and caps the DOM at 200 rows so firehose channels stay at 60fps. Adapters reconnect with jittered exponential backoff (capped at 30s, giving up after 10 consecutive failures) and push status events that drive the masthead lamps.

```
   TWITCH ──(anonymous IRC/WebSocket)──┐
                                       │
   KICK ──(Pusher WebSocket)───────────┤      ┌─────────────────┐      ┌──────────────┐
                                       ├──────│   AGGREGATOR    │──────│   THE WIRE   │
   X ──(simulated feed, DEMO)──────────┘      │  normalize +    │  ws  │  React tape  │
                                              │  merge + status │      │  + ticker    │
            one Adapter per channel           └─────────────────┘      └──────────────┘
     connect() · disconnect() · onMessage · onStatus
```

- **Twitch** — anonymous IRC over WebSocket (`justinfan` nick). Tags parsed for display names, colors, and emote ranges; emotes render inline from Twitch's CDN.
- **Kick** — channel slug resolved to a chatroom ID via Kick's API (through passthrough proxies, since Kick's edge TLS-fingerprints server-side clients), then subscribed on Kick's public Pusher WebSocket.
- **X** — honest note: there is no clean public X chat API, so the X adapter runs a **simulated feed** (marked DEMO in code). The adapter interface is real; a live source drops in without touching the UI.

## X broadcast live chat (experimental — `x-live-spike`)

This branch adds a **real** live-chat path for X broadcasts on top of the simulated
feed. X broadcasts still run on legacy **Periscope** infrastructure, and the
read-only chat is reachable with only a guest token — no X account, no paid API.

- Paste a broadcast URL (`x.com/i/broadcasts/{id}`) into the X field → the adapter
  attempts **live mode**: guest token → media key → stream status → chat token →
  Periscope `accessChatPublic` → `chatnow` websocket → real messages.
- A bare `@handle` keeps the existing **simulated feed**.
- **Any failure at any step falls back silently to the sim** — the app never breaks.
- Server logs each step for diagnosis: `MEDIA KEY → STATUS → CHAT ACCESS → WS CONNECTED → FIRST MESSAGE`.

**Status:** verified end-to-end up to an authenticated, connected chat websocket on a
live broadcast; real message-text parsing is implemented but was not yet observed
live only because the one test broadcast had a silent chat before it ended. Full
flow, endpoints, frame shapes, and gotchas: [`docs/x-broadcast-chat.md`](docs/x-broadcast-chat.md).
