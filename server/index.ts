import { readFileSync } from 'node:fs'
import { WebSocketServer, WebSocket } from 'ws'
import { parseChannels } from '../shared/channels'
import { Adapter, KickAdapter, TwitchAdapter, XAdapter } from './adapters'
import { log } from './log'
import type { AdapterState, Platform, WireMessage } from './types'

// minimal .env loader — secrets like X_BEARER_TOKEN, no dependency needed
try {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
} catch { /* no .env file — fine */ }

const PORT = 8081
const PLATFORMS: Platform[] = ['twitch', 'kick', 'x']

process.on('unhandledRejection', (err) => log('chax', `unhandled rejection: ${err}`))
process.on('uncaughtException', (err) => log('chax', `uncaught exception: ${err.message}`))

const wss = new WebSocketServer({ port: PORT })
log('chax', `wire room open on ws://localhost:${PORT}`)

interface Entry {
  adapter: Adapter
  state: AdapterState
  detail?: string
}

wss.on('connection', (sock: WebSocket) => {
  const send = (payload: unknown) => {
    if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify(payload))
  }

  // one adapter per (platform, channel) — the session merges them all
  const entries = new Map<string, Entry>()

  const sendAggregate = (platform: Platform) => {
    const list = [...entries.entries()]
      .filter(([key]) => key.startsWith(`${platform}:`))
      .map(([, entry]) => entry)
    let state: AdapterState = 'off'
    let detail: string | undefined
    if (list.length) {
      if (list.some((e) => e.state === 'connected')) state = 'connected'
      else if (list.some((e) => e.state === 'connecting')) state = 'connecting'
      else if (list.some((e) => e.state === 'disconnected')) state = 'disconnected'
      if (state === 'disconnected') detail = list.find((e) => e.detail)?.detail
    }
    send({ type: 'status', platform, state, detail })
  }

  const createEntry = (platform: Platform, channel: string): Entry => {
    const key = `${platform}:${channel}`
    const emit = (message: WireMessage) => send({ type: 'message', message })
    const pushState = (state: AdapterState, detail?: string) => {
      const entry = entries.get(key)
      if (entry) {
        entry.state = state
        entry.detail = detail
      }
      sendAggregate(platform)
    }
    const adapter =
      platform === 'twitch'
        ? new TwitchAdapter(platform, emit, pushState)
        : platform === 'kick'
          ? new KickAdapter(platform, emit, pushState)
          : new XAdapter(platform, emit, pushState)
    return { adapter, state: 'off' }
  }

  sock.on('message', (raw) => {
    let msg: { type?: string; refresh?: boolean } & Partial<Record<Platform, string>>
    try { msg = JSON.parse(raw.toString()) } catch { return }
    if (msg.type !== 'join') return
    for (const platform of PLATFORMS) {
      const channels = parseChannels(msg[platform])
      const wanted = new Set(channels.map((c) => `${platform}:${c}`))
      for (const [key, entry] of [...entries]) {
        if (key.startsWith(`${platform}:`) && !wanted.has(key)) {
          entries.delete(key)
          entry.adapter.disconnect()
        }
      }
      for (const channel of channels) {
        const key = `${platform}:${channel}`
        const existing = entries.get(key)
        if (!existing) {
          const entry = createEntry(platform, channel)
          entries.set(key, entry)
          entry.adapter.connect(channel)
        } else if (msg.refresh) {
          existing.adapter.redial()
        }
      }
      sendAggregate(platform)
    }
  })

  sock.on('close', () => {
    for (const [key, entry] of [...entries]) {
      entries.delete(key)
      entry.adapter.disconnect()
    }
  })
})
