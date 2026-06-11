# CHAX — The Attention Wire

CHAX is a real-time unified chat aggregator that merges live Twitch, Kick, and X chat into one strictly chronological tape, styled as a 1929 financial newswire desk — engraved serif masthead, wire-terminal mono, status lamps, and a rolling stock ticker of live message statistics.

Run it: `npm i && npm run dev` — zero API keys, zero configuration. Or `npm run demo` to open pre-filled with high-traffic channels, one click from a full wire.

Built with Vite + React + TypeScript over a Node WebSocket aggregator: one adapter per channel (anonymous Twitch IRC, Kick's public Pusher feed, simulated X behind the same real interface), normalized to a single stream with jittered-backoff reconnects, 100ms render batching, and a 200-row DOM cap that holds 60fps on firehose channels.
