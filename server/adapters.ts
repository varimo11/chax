import WebSocket from 'ws'
import { log } from './log'
import type { AdapterState, Platform, WireEmote, WireMessage } from './types'

let seq = 0
const nextId = (platform: Platform) => `${platform}-${Date.now()}-${seq++}`

const MAX_ATTEMPTS = 10
const MAX_BACKOFF_MS = 30_000

export abstract class Adapter {
  protected channel = ''
  protected closed = true
  private attempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    public readonly platform: Platform,
    protected emit: (msg: WireMessage) => void,
    protected pushState: (state: AdapterState, detail?: string) => void,
  ) {}

  connect(channel: string) {
    if (!this.closed && this.channel === channel) return
    this.reset()
    this.closed = false
    this.channel = channel
    this.attempts = 0
    this.pushState('connecting')
    this.open()
  }

  disconnect() {
    if (this.closed) return
    this.reset()
    this.closed = true
    this.pushState('off')
    log(this.platform, `OFF THE WIRE — ${this.channel}`)
  }

  // manual reconnect: drop the line and dial again from a clean slate;
  // also recovers an adapter that gave up after max attempts
  redial() {
    if (this.closed) return
    this.reset()
    this.attempts = 0
    this.pushState('connecting')
    log(this.platform, `REDIAL — ${this.channel}`)
    this.open()
  }

  private reset() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.teardown()
  }

  protected abstract open(): void
  protected abstract teardown(): void

  protected onUp() {
    this.attempts = 0
    this.pushState('connected')
    log(this.platform, `ON THE WIRE — ${this.channel}`)
  }

  protected onDown(reason?: string) {
    if (this.closed) return
    this.teardown()
    const why = reason ?? 'connection closed'
    if (this.attempts >= MAX_ATTEMPTS) {
      this.pushState('disconnected', `${why} — gave up after ${MAX_ATTEMPTS} attempts`)
      log(this.platform, `WIRE DOWN — ${this.channel} (${why}), gave up after ${MAX_ATTEMPTS} attempts`)
      return
    }
    this.pushState('disconnected', why)
    // exponential backoff with jitter, capped at 30s, so a flapping upstream
    // never turns into a synchronized reconnect storm
    const base = 1000 * 2 ** this.attempts++
    const delay = Math.min(MAX_BACKOFF_MS, Math.round(base * (0.75 + Math.random() * 0.5)))
    log(this.platform, `WIRE DOWN — ${this.channel} (${why}), redial in ${(delay / 1000).toFixed(1)}s`)
    this.reconnectTimer = setTimeout(() => {
      if (this.closed) return
      this.pushState('connecting')
      this.open()
    }, delay)
  }
}

/* ────────────────────────────── TWITCH ────────────────────────────── */

function unescapeTag(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '\\' && i + 1 < value.length) {
      const n = value[++i]
      out += n === 's' ? ' ' : n === ':' ? ';' : n === 'n' ? '\n' : n === 'r' ? '\r' : n
    } else out += value[i]
  }
  return out
}

function parseIrc(line: string) {
  let rest = line
  const tags: Record<string, string> = {}
  if (rest.startsWith('@')) {
    const i = rest.indexOf(' ')
    for (const kv of rest.slice(1, i).split(';')) {
      const eq = kv.indexOf('=')
      if (eq > 0) tags[kv.slice(0, eq)] = unescapeTag(kv.slice(eq + 1))
    }
    rest = rest.slice(i + 1)
  }
  let prefix = ''
  if (rest.startsWith(':')) {
    const i = rest.indexOf(' ')
    prefix = rest.slice(1, i)
    rest = rest.slice(i + 1)
  }
  let trailing: string | undefined
  const t = rest.indexOf(' :')
  if (t !== -1) {
    trailing = rest.slice(t + 2)
    rest = rest.slice(0, t)
  }
  const [command, ...params] = rest.split(' ').filter(Boolean)
  return { tags, prefix, command, params, trailing }
}

function parseTwitchEmotes(tag: string | undefined, text: string): WireEmote[] {
  if (!tag) return []
  const chars = Array.from(text)
  const out: WireEmote[] = []
  const seen = new Set<string>()
  for (const part of tag.split('/')) {
    const ci = part.indexOf(':')
    if (ci === -1) continue
    const id = part.slice(0, ci)
    const [s, e] = part.slice(ci + 1).split(',')[0].split('-').map(Number)
    if (Number.isNaN(s) || Number.isNaN(e)) continue
    const code = chars.slice(s, e + 1).join('')
    if (code && !seen.has(code)) {
      seen.add(code)
      out.push({ code, url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0` })
    }
  }
  return out
}

export class TwitchAdapter extends Adapter {
  private ws: WebSocket | null = null

  protected open() {
    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
    this.ws = ws
    ws.on('open', () => {
      try {
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
        ws.send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`)
        ws.send(`JOIN #${this.channel.toLowerCase()}`)
      } catch (err) {
        this.onDown(err instanceof Error ? err.message : String(err))
      }
    })
    ws.on('message', (data) => {
      for (const line of data.toString().split('\r\n')) {
        if (line) this.handleLine(line)
      }
    })
    ws.on('close', () => this.onDown())
    ws.on('error', (err) => log('twitch', `socket error — ${this.channel}: ${err.message}`))
  }

  protected teardown() {
    if (this.ws) {
      this.ws.removeAllListeners()
      this.ws.on('error', () => { /* swallow late errors from a dying socket */ })
      try { this.ws.close() } catch { /* already dead */ }
      this.ws = null
    }
  }

  private handleLine(line: string) {
    if (line.startsWith('PING')) {
      this.ws?.send(line.replace('PING', 'PONG'))
      return
    }
    const { tags, prefix, command, trailing } = parseIrc(line)
    if (command === '366') this.onUp() // end of NAMES — join confirmed
    else if (command === 'RECONNECT') this.onDown('server requested reconnect')
    else if (command === 'PRIVMSG' && trailing !== undefined) {
      let text = trailing
      if (text.startsWith('\u0001ACTION ')) text = text.slice(8).replace(/\u0001$/, '')
      const username = tags['display-name'] || prefix.split('!')[0] || 'anonymous'
      this.emit({
        id: tags.id || nextId('twitch'),
        platform: 'twitch',
        channel: this.channel,
        username,
        userColor: tags.color || undefined,
        text,
        timestamp: Number(tags['tmi-sent-ts']) || Date.now(),
        emotes: parseTwitchEmotes(tags.emotes, text),
      })
    }
  }
}

/* ─────────────────────────────── KICK ─────────────────────────────── */

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const KICK_PUSHER_KEYS = ['32cbd69e4b950bf97679', 'eb1d5f283081a78b932c']
const chatroomCache = new Map<string, number>()

async function fetchKickChannel(slug: string): Promise<number> {
  const cached = chatroomCache.get(slug)
  if (cached) return cached
  const target = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`
  // kick.com sits behind TLS-fingerprinting protection, so a direct server-side
  // fetch is usually blocked; fall back to public passthrough proxies.
  const attempts = [
    target,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`,
    `https://r.jina.ai/${target}`,
  ]
  let lastError = 'unreachable'
  for (const url of attempts) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) {
        lastError = `HTTP ${res.status}`
        continue
      }
      const body = await res.text()
      const jsonStart = body.indexOf('{"id"') // jina wraps JSON in markdown prose
      if (jsonStart === -1) {
        lastError = 'no JSON in response'
        continue
      }
      const data = JSON.parse(body.slice(jsonStart, body.lastIndexOf('}') + 1))
      const id = data?.chatroom?.id
      if (typeof id === 'number') {
        chatroomCache.set(slug, id)
        return id
      }
      lastError = 'no chatroom id in payload'
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
    }
  }
  throw new Error(`could not resolve kick channel "${slug}": ${lastError}`)
}

function parseKickContent(content: string): { text: string; emotes: WireEmote[] } {
  const emotes: WireEmote[] = []
  const seen = new Set<string>()
  const text = content.replace(/\[emote:(\d+):([^\]]*)\]/g, (_, id: string, name: string) => {
    const code = name || `emote${id}`
    if (!seen.has(code)) {
      seen.add(code)
      emotes.push({ code, url: `https://files.kick.com/emotes/${id}/fullsize` })
    }
    return code
  })
  return { text, emotes }
}

export class KickAdapter extends Adapter {
  private ws: WebSocket | null = null
  private keyIndex = 0
  private subscribed = false
  private generation = 0

  protected open() {
    const slug = this.channel
    // a redial during this fetch starts a new generation — the stale
    // continuation must not open a second pusher socket
    const gen = ++this.generation
    fetchKickChannel(slug)
      .then((chatroomId) => {
        if (this.closed || this.generation !== gen || this.channel !== slug) return
        this.keyIndex = 0
        this.openPusher(chatroomId)
      })
      .catch((err: unknown) => {
        if (this.closed || this.generation !== gen) return
        this.onDown(err instanceof Error ? err.message : String(err))
      })
  }

  private openPusher(chatroomId: number) {
    const key = KICK_PUSHER_KEYS[this.keyIndex]
    const ws = new WebSocket(
      `wss://ws-us2.pusher.com/app/${key}?protocol=7&client=js&version=8.4.0&flash=false`,
    )
    this.ws = ws
    this.subscribed = false
    ws.on('message', (raw) => {
      let frame: { event?: string; data?: string }
      try { frame = JSON.parse(raw.toString()) } catch { return }
      switch (frame.event) {
        case 'pusher:connection_established':
          ws.send(JSON.stringify({
            event: 'pusher:subscribe',
            data: { auth: '', channel: `chatrooms.${chatroomId}.v2` },
          }))
          break
        case 'pusher:ping':
          ws.send(JSON.stringify({ event: 'pusher:pong', data: {} }))
          break
        case 'pusher_internal:subscription_succeeded':
          this.subscribed = true
          this.onUp()
          break
        default:
          if (frame.event?.endsWith('ChatMessageEvent') && frame.data) this.handleChat(frame.data)
      }
    })
    ws.on('close', () => {
      // a bad app key closes the socket before the subscription lands — try the next one
      if (!this.closed && !this.subscribed && this.keyIndex < KICK_PUSHER_KEYS.length - 1) {
        this.keyIndex++
        this.teardown()
        this.openPusher(chatroomId)
      } else {
        this.onDown()
      }
    })
    ws.on('error', (err) => log('kick', `socket error — ${this.channel}: ${err.message}`))
  }

  private handleChat(data: string) {
    let payload: {
      id?: string
      content?: string
      sender?: { username?: string; identity?: { color?: string } }
    }
    try { payload = JSON.parse(data) } catch { return }
    const { text, emotes } = parseKickContent(payload.content ?? '')
    if (!text.trim()) return
    this.emit({
      id: payload.id || nextId('kick'),
      platform: 'kick',
      channel: this.channel,
      username: payload.sender?.username ?? 'unknown',
      userColor: payload.sender?.identity?.color || undefined,
      text,
      timestamp: Date.now(),
      emotes,
    })
  }

  protected teardown() {
    if (this.ws) {
      this.ws.removeAllListeners()
      this.ws.on('error', () => { /* swallow late errors from a dying socket */ })
      try { this.ws.close() } catch { /* already dead */ }
      this.ws = null
    }
  }
}

/* ──────────────────────────────── X ───────────────────────────────── */
// LIVE MODE: set X_BEARER_TOKEN (X API v2, Basic tier or above — recent-search
// read access) and the adapter polls /2/tweets/search/recent for posts
// mentioning, replying to, or from the handle.
// DEMO MODE: without a token, X exposes no free public firehose, so the
// adapter satisfies the same interface with a realistic simulated stream.

const X_HANDLES = [
  'tapereader88', 'wirewatcher', '0xMilo', 'NYSEghost', 'fadeking_', 'longshort_lou',
  'BubbleDesk', 'margin_call_mike', 'penny_prophet', 'closingbell_', 'theflowtrader',
  'spec_jess', 'DowJonesDiary', 'shortsqueezer', 'bidask_betty', 'openoutcry',
]

const X_LINES = [
  'this stream is genuinely unhinged right now',
  'the wire never lies',
  'chat is moving faster than the tape',
  'someone clip that immediately',
  'up only. simple as.',
  'bro is printing content tonight',
  'I have never seen numbers like this',
  'the desk is LOUD tonight',
  'calling the top right here',
  'buying every dip {handle} gives me',
  'this is the most bullish thing I have seen all week',
  '{handle} is cooking and the whole timeline knows it',
  'tape don’t lie, volume is real',
  'who else watching this live',
  'screenshotting this for the history books',
  'sell the rip? no. never.',
  'this aged well. very well.',
  'attention is the only asset class',
  'the floor is going crazy rn',
  'somebody check on the shorts',
  'ringing the bell on this one',
  'liquidity is a meme, attention is forever',
  'front page of the wire tomorrow, guaranteed',
  'I was here. remember this candle.',
  'risk desk has left the building',
  'this is what peak programming looks like',
  '{handle} just moved the whole market',
  'paper hands could never sit through this',
  'the ticker speaks for itself',
  'no notes. flawless broadcast.',
]

const X_POLL_MS = 12_000 // recent-search rate budget: ~1 request / 12s per handle

/* ── live: X broadcast (Periscope) chat ──
 * Full flow + gotchas documented in docs/x-broadcast-chat.md.
 * Endpoints/headers mirror the maintained reference badlogic/twitter-broadcast-chat. */

// public X web bearer (same token x.com's own web client ships) — read-only, no account
const X_WEB_BEARER =
  'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA'

function xApiHeaders(guestToken?: string): Record<string, string> {
  return {
    authorization: `Bearer ${X_WEB_BEARER}`,
    accept: 'application/json, text/plain, */*',
    'user-agent': BROWSER_UA,
    'x-twitter-active-user': 'yes',
    'x-twitter-client-language': 'en',
    ...(guestToken ? { 'x-guest-token': guestToken } : {}),
  }
}

// pull a broadcast id out of a full URL (case-sensitive — must not be lowercased)
export function extractBroadcastId(input: string): string | null {
  const m = input.match(/i\/broadcasts\/([A-Za-z0-9]+)/)
  if (m) return m[1]
  // a bare 13-char base62 token is also accepted as a direct broadcast id
  if (/^[A-Za-z0-9]{12,16}$/.test(input) && /[A-Z]/.test(input) && /[a-z]/.test(input)) return input
  return null
}

interface BroadcastChat {
  broadcastId: string
  title?: string
  endpoint: string
  accessToken: string
}

async function bootstrapBroadcastChat(
  broadcastId: string,
  step: (label: string, detail: string) => void,
): Promise<BroadcastChat> {
  const guest = await fetch('https://api.x.com/1.1/guest/activate.json', {
    method: 'POST',
    headers: xApiHeaders(),
    signal: AbortSignal.timeout(10_000),
  })
    .then((r) => r.json() as Promise<{ guest_token?: string }>)
    .then((j) => j.guest_token)
    .catch(() => undefined)

  const show = await fetchJson(
    `https://x.com/i/api/1.1/broadcasts/show.json?ids=${encodeURIComponent(broadcastId)}`,
    { headers: xApiHeaders(guest) },
  )
  const broadcast = show?.broadcasts?.[broadcastId]
  const mediaKey: string | undefined = broadcast?.media_key
  if (!mediaKey) throw new Error('no media_key (broadcast not found / expired)')
  const running = broadcast.state === 'RUNNING'
  step('MEDIA KEY', `${mediaKey} (${broadcast.state ?? '?'} @${broadcast.username ?? '?'})`)

  const status = await fetchJson(
    `https://x.com/i/api/1.1/live_video_stream/status/${encodeURIComponent(mediaKey)}?client=web`,
    { headers: xApiHeaders(guest) },
  )
  if (!status?.chatToken) throw new Error('no chatToken in stream status')
  step('STATUS', `${status.source?.status ?? '?'} — chatToken present`)

  const access = await fetchJson('https://proxsee-cf.pscp.tv/api/v2/accessChatPublic', {
    method: 'POST',
    headers: {
      accept: '*/*',
      origin: 'https://x.com',
      referer: 'https://x.com/',
      'content-type': 'application/json',
      'user-agent': BROWSER_UA,
      'x-periscope-user-agent': 'Twitter/m5',
      'x-attempt': '1',
    },
    body: JSON.stringify({ chat_token: status.chatToken }),
  })
  let endpoint: string | undefined = access?.endpoint ?? access?.replay_endpoint
  const accessToken: string | undefined = access?.access_token ?? access?.replay_access_token
  if (!endpoint || !accessToken) throw new Error('no chat endpoint/token from accessChatPublic')
  // accessChatPublic intermittently hands back the replay host (which has no live
  // `chatnow` socket → 404) even for a RUNNING broadcast. Swap to the live
  // ancillary host so the websocket connects reliably. (see docs)
  if (running && endpoint.includes('chatman-replay')) {
    endpoint = endpoint.replace('chatman-replay', 'prod-chatman-ancillary')
  }
  step('CHAT ACCESS', `endpoint ${endpoint}`)

  return { broadcastId, title: broadcast.status, endpoint, accessToken }
}

async function fetchJson(url: string, init: RequestInit): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000) })
  const text = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).pathname}`)
  return JSON.parse(text)
}

// outer {kind:1, payload} chat frame → { username, text, timestampMs } | null
function parseBroadcastFrame(raw: string): { username: string; text: string; ts: number } | null {
  let outer: any
  try { outer = JSON.parse(raw) } catch { return null }
  if (outer?.kind !== 1 || !outer.payload) return null
  let body: any = (() => { try { return JSON.parse(outer.payload) } catch { return null } })()?.body
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { return null } }
  const text = typeof body?.body === 'string' ? body.body.trim() : ''
  if (!text) return null
  let sender: any
  try { sender = JSON.parse(outer.payload).sender } catch { /* ignore */ }
  return {
    username: body?.username || sender?.username || 'unknown',
    text,
    ts: typeof body?.timestamp === 'number' ? body.timestamp : Date.now(),
  }
}

export class XAdapter extends Adapter {
  private timer: ReturnType<typeof setTimeout> | null = null
  private ws: WebSocket | null = null
  private sinceId: string | undefined
  private up = false

  protected open() {
    this.up = false
    const broadcastId = extractBroadcastId(this.channel)
    if (broadcastId) this.openBroadcast(broadcastId)
    else if (process.env.X_BEARER_TOKEN) this.liveLoop(process.env.X_BEARER_TOKEN)
    else this.openSim()
  }

  /* ── live: X broadcast chat over the Periscope websocket ── */

  private openBroadcast(broadcastId: string) {
    const step = (label: string, detail: string) => log('x', `${label} — ${detail}`)
    bootstrapBroadcastChat(broadcastId, step)
      .then((chat) => {
        if (this.closed || extractBroadcastId(this.channel) !== broadcastId) return
        this.connectBroadcastWs(chat)
      })
      .catch((err: unknown) => {
        // ANY failure → silent fallback to the sim, never break the app
        log('x', `broadcast chat unavailable (${err instanceof Error ? err.message : err}) — falling back to demo feed`)
        if (!this.closed) this.openSim()
      })
  }

  private connectBroadcastWs(chat: BroadcastChat) {
    const wsUrl = `${chat.endpoint.replace(/^http/, 'ws').replace(/\/$/, '')}/chatapi/v1/chatnow`
    const ws = new WebSocket(wsUrl)
    this.ws = ws
    let firstMessage = true
    const fellBack = () => {
      if (this.closed || this.ws !== ws) return
      this.ws = null
      log('x', 'broadcast ws closed — falling back to demo feed')
      this.openSim()
    }
    ws.on('open', () => {
      log('x', `WS CONNECTED — ${wsUrl}`)
      ws.send(JSON.stringify({ payload: JSON.stringify({ access_token: chat.accessToken }), kind: 3 }))
      ws.send(JSON.stringify({
        payload: JSON.stringify({ body: JSON.stringify({ room: chat.broadcastId }), kind: 1 }),
        kind: 2,
      }))
      if (!this.up) { this.up = true; this.onUp() }
    })
    ws.on('message', (raw) => {
      const msg = parseBroadcastFrame(raw.toString())
      if (!msg) return
      if (firstMessage) { firstMessage = false; log('x', `FIRST MESSAGE — @${msg.username}: ${msg.text.slice(0, 40)}`) }
      this.emit({
        id: nextId('x'),
        platform: 'x',
        channel: this.channel,
        username: msg.username,
        text: msg.text,
        timestamp: msg.ts,
      })
    })
    ws.on('close', fellBack)
    ws.on('error', (err) => log('x', `broadcast ws error: ${err.message}`))
  }

  /* ── live: X API v2 recent search ── */

  private async liveLoop(token: string) {
    let delay = X_POLL_MS + Math.random() * 3000
    try {
      const rateLimited = await this.pollOnce(token)
      if (rateLimited) {
        delay = 60_000 // hold the line, don't burn the quota
      } else if (!this.up) {
        this.up = true
        this.onUp()
      }
    } catch (err) {
      this.onDown(err instanceof Error ? err.message : String(err))
      return // onDown owns the redial schedule from here
    }
    if (this.closed) return
    this.timer = setTimeout(() => this.liveLoop(token), delay)
  }

  private async pollOnce(token: string): Promise<boolean> {
    const handle = this.channel
    const params = new URLSearchParams({
      query: `(@${handle} OR to:${handle} OR from:${handle}) -is:retweet`,
      'tweet.fields': 'created_at,author_id',
      expansions: 'author_id',
      'user.fields': 'username',
      max_results: '25',
    })
    if (this.sinceId) params.set('since_id', this.sinceId)
    else params.set('start_time', new Date(Date.now() - 60_000).toISOString())
    const res = await fetch(`https://api.x.com/2/tweets/search/recent?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status === 429) return true
    if (res.status === 401 || res.status === 403) {
      throw new Error(`X API rejected the bearer token (HTTP ${res.status} — recent search needs Basic tier or above)`)
    }
    if (!res.ok) throw new Error(`X API HTTP ${res.status}`)
    const body = (await res.json()) as {
      data?: { id: string; text: string; author_id?: string; created_at?: string }[]
      includes?: { users?: { id: string; username: string }[] }
      meta?: { newest_id?: string }
    }
    if (body.meta?.newest_id) this.sinceId = body.meta.newest_id
    if (!body.data?.length) return false
    const users = new Map((body.includes?.users ?? []).map((u) => [u.id, u.username]))
    for (const tweet of [...body.data].reverse()) { // API returns newest first
      this.emit({
        id: `x-${tweet.id}`,
        platform: 'x',
        channel: this.channel,
        username: users.get(tweet.author_id ?? '') ?? 'unknown',
        text: tweet.text.replace(/\s+/g, ' ').trim(),
        timestamp: tweet.created_at ? Date.parse(tweet.created_at) : Date.now(),
      })
    }
    return false
  }

  /* ── demo: simulated stream behind the same interface ── */

  private openSim() {
    // simulate a dial-up handshake, then begin the stream
    this.timer = setTimeout(() => {
      this.onUp()
      this.scheduleNextSim()
    }, 500 + Math.random() * 400)
  }

  private scheduleNextSim() {
    this.timer = setTimeout(() => {
      if (this.closed) return
      const line = X_LINES[Math.floor(Math.random() * X_LINES.length)]
      this.emit({
        id: nextId('x'),
        platform: 'x',
        channel: this.channel,
        username: X_HANDLES[Math.floor(Math.random() * X_HANDLES.length)],
        text: line.replace('{handle}', `@${this.channel}`),
        timestamp: Date.now(),
      })
      this.scheduleNextSim()
    }, 800 + Math.random() * 3800)
  }

  protected teardown() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.ws) {
      this.ws.removeAllListeners()
      this.ws.on('error', () => { /* swallow late errors from a dying socket */ })
      try { this.ws.close() } catch { /* already dead */ }
      this.ws = null
    }
  }
}
