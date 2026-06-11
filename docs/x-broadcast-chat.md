# X (Twitter) Broadcast Chat — live integration

How CHAX pulls **real** chat from an X broadcast (`x.com/i/broadcasts/{id}`).
X broadcasts still run on legacy **Periscope** infrastructure, and the read-only
chat path is reachable with only a guest token — no X account, no paid API.

Implemented entirely inside `server/adapters.ts` → `XAdapter`. Any failure at any
step falls back silently to the simulated feed; the app never errors.

## Input → mode

- X field contains a broadcast URL `x.com/i/broadcasts/{id}` (or a mixed-case
  13-char id) → **LIVE broadcast chat**.
- Bare `@handle` → **simulated feed** (X has no free public per-handle chat firehose).
- `X_BEARER_TOKEN` set + bare handle → optional X API v2 recent-search polling
  (separate path, needs Basic tier; see code).

### Gotcha: channel normalisation
`shared/channels.ts → normalizeChannel` lowercases input and splits on `/`, which
destroys both a broadcast URL and a case-sensitive base62 broadcast id. It has a
dedicated early-return that preserves `i/broadcasts/{id}` intact. This is the one
required touch outside `XAdapter` — without it the adapter never receives a usable id.

## The flow (5 steps)

All requests send a browser `user-agent`. X API requests also send the public web
bearer + a guest token.

```
1. GUEST TOKEN   POST https://api.x.com/1.1/guest/activate.json
                 headers: authorization: Bearer <X_WEB_BEARER>, x-twitter-active-user: yes
                 → { guest_token }

2. MEDIA KEY     GET  https://x.com/i/api/1.1/broadcasts/show.json?ids={id}
                 headers: bearer + x-guest-token
                 → broadcasts[id].media_key   (also .state, .username, .status[title])

3. STATUS        GET  https://x.com/i/api/1.1/live_video_stream/status/{media_key}?client=web
                 headers: bearer + x-guest-token
                 → { chatToken, source: { status: "LIVE_PUBLIC" }, ... }

4. CHAT ACCESS   POST https://proxsee-cf.pscp.tv/api/v2/accessChatPublic
                 headers: origin/referer https://x.com, x-periscope-user-agent: Twitter/m5
                 body:    { "chat_token": <chatToken> }
                 → { endpoint, access_token }            (live host: chatman-<region>.pscp.tv)
                   for replays: { replay_endpoint, replay_access_token } + host chatman-replay-<region>

5. WEBSOCKET     wss://<endpoint-host>/chatapi/v1/chatnow
                 on open, send two frames:
                   { "kind": 3, "payload": "{\"access_token\":\"<access_token>\"}" }
                   { "kind": 2, "payload": "{\"body\":\"{\\\"room\\\":\\\"<id>\\\"}\",\"kind\":1}" }
```

Endpoints work **anonymously** too (plain `api.x.com/1.1/...` without bearer/guest in
quick tests), but the guest-token + `x.com/i/api` route mirrors the maintained
reference and is more reliable; that is what ships.

## Incoming chat frame shape

Each WS frame is JSON `{ kind, payload }`. **Chat messages are outer `kind === 1`.**
`payload` is a JSON string; parse it, then its `.body` is itself a JSON string —
parse again. The text lives at the inner `.body`:

```jsonc
// outer frame
{ "kind": 1, "payload": "{...}" }
// JSON.parse(payload):
{ "kind": 1,
  "sender": { "username": "joe", "display_name": "Joe", "participant_index": 833276031 },
  "body": "{\"body\":\"hello wire\",\"timestamp\":1780, \"username\":\"joe\", \"uuid\":\"...\"}" }
// JSON.parse(payload).body:
{ "body": "hello wire", "timestamp": 1780, "username": "joe", "uuid": "..." }
```

- text   = inner `.body` (skip frames where it is empty — those are joins/presence)
- user   = inner `.username` ?? outer `.sender.username`
- ts     = inner `.timestamp` (ms) ?? now

Outer `kind === 2` frames are room joins/presence (`body` has `{room,following,...}`,
no text) — ignored.

## Step logs

`XAdapter` logs each step so a failure is diagnosable:
`MEDIA KEY → STATUS → CHAT ACCESS → WS CONNECTED → FIRST MESSAGE`.

## Verified state (2026-06-11)

- Steps 1–4 confirmed working against live + ended broadcasts (SpaceX, NBA, Raiders,
  Alibaba), fully anonymous. `chatToken` and a chat `endpoint`/`access_token` returned
  every time.
- Replay history (`POST {endpoint}/chatapi/v1/history`, body
  `{access_token,cursor,limit,since,quick_get}`) returns frames, but tested replays
  retained only join/presence frames — **no text** — so message text could not be
  proven from a replay.
- The `chatnow` **WebSocket exists only on the live host**; replay hosts
  (`chatman-replay-*`) return **404**, which the adapter treats as a fallback.
- Therefore real text-message flow must be confirmed against a **currently-live**
  broadcast. End-to-end wiring + graceful fallback are verified through the real server.

## Reference

- `github.com/badlogic/twitter-broadcast-chat` — maintained, same 5-step flow; source
  of the exact WS frames and parse logic.
- `github.com/offish/twitter-x-broadcast-downloader` — steps 1–3 (media key + stream),
  no chat.
