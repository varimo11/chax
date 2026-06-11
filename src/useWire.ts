import { useCallback, useEffect, useRef, useState } from 'react'
import { parseChannels } from '../shared/channels'
import type { AdapterState, Channels, Platform, PlatformStatus, WireMessage } from './types'
import { PLATFORMS } from './types'

const WIRE_URL = 'ws://localhost:8081'
const MAX_MESSAGES = 200

export interface Wire {
  messages: WireMessage[]
  statuses: Record<Platform, PlatformStatus>
  counts: Record<Platform, number>
  multi: Record<Platform, boolean>
  rate: number
  uptime: number
  joined: boolean
  anyLive: boolean
  join: (channels: Channels) => void
  refresh: (channels: Channels) => void
  close: () => void
}

const IDLE_STATUSES: Record<Platform, PlatformStatus> = {
  twitch: { state: 'off' },
  kick: { state: 'off' },
  x: { state: 'off' },
}

export function useWire(): Wire {
  const [messages, setMessages] = useState<WireMessage[]>([])
  const [statuses, setStatuses] = useState<Record<Platform, PlatformStatus>>(IDLE_STATUSES)
  const [counts, setCounts] = useState<Record<Platform, number>>({ twitch: 0, kick: 0, x: 0 })
  const [multi, setMulti] = useState<Record<Platform, boolean>>({
    twitch: false,
    kick: false,
    x: false,
  })
  const [rate, setRate] = useState(0)
  const [uptime, setUptime] = useState(0)
  const [joined, setJoined] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)
  const bufferRef = useRef<WireMessage[]>([])
  const stampsRef = useRef<number[]>([])
  const wantedRef = useRef<Channels | null>(null)
  const startRef = useRef<number | null>(null)
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // batch incoming messages and flush on an interval so a busy channel
  // (50+ msg/s) doesn't trigger 50+ renders per second
  useEffect(() => {
    const flush = setInterval(() => {
      if (!bufferRef.current.length) return
      const batch = bufferRef.current
      bufferRef.current = []
      const now = Date.now()
      for (let i = 0; i < batch.length; i++) stampsRef.current.push(now)
      setMessages((prev) => {
        const next = prev.concat(batch)
        // sort-on-insert: multiple sources mean arrival order isn't
        // timestamp order — keep the ledger strictly chronological
        next.sort((a, b) => a.timestamp - b.timestamp)
        return next.length > MAX_MESSAGES ? next.slice(next.length - MAX_MESSAGES) : next
      })
      setCounts((prev) => {
        const next = { ...prev }
        for (const m of batch) next[m.platform]++
        return next
      })
    }, 100)
    const tick = setInterval(() => {
      const cutoff = Date.now() - 10_000
      stampsRef.current = stampsRef.current.filter((t) => t >= cutoff)
      setRate(stampsRef.current.length / 10)
      if (startRef.current) setUptime(Math.floor((Date.now() - startRef.current) / 1000))
    }, 1000)
    return () => {
      clearInterval(flush)
      clearInterval(tick)
    }
  }, [])

  useEffect(() => () => {
    if (retryRef.current) clearTimeout(retryRef.current)
    wsRef.current?.close()
  }, [])

  const openSocket = useCallback(() => {
    const ws = new WebSocket(WIRE_URL)
    wsRef.current = ws
    ws.onopen = () => {
      if (wantedRef.current) ws.send(JSON.stringify({ type: 'join', ...wantedRef.current }))
    }
    ws.onmessage = (ev) => {
      let data: {
        type?: string
        message?: WireMessage
        platform?: Platform
        state?: AdapterState
        detail?: string
      }
      try { data = JSON.parse(ev.data) } catch { return }
      if (data.type === 'message' && data.message) {
        bufferRef.current.push(data.message)
      } else if (data.type === 'status' && data.platform && data.state) {
        const { platform, state, detail } = data
        setStatuses((prev) => ({ ...prev, [platform]: { state, detail } }))
      }
    }
    ws.onclose = () => {
      if (wsRef.current !== ws) return
      wsRef.current = null
      if (!wantedRef.current) return
      // backend went away — mark active wires down and redial
      setStatuses((prev) => {
        const next = { ...prev }
        for (const p of PLATFORMS) {
          if (next[p].state !== 'off') next[p] = { state: 'disconnected', detail: 'wire room offline' }
        }
        return next
      })
      retryRef.current = setTimeout(openSocket, 2000)
    }
  }, [])

  const uptimeRef = useRef(0)
  uptimeRef.current = uptime

  const sendOrDial = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload))
    } else if (!ws || ws.readyState !== WebSocket.CONNECTING) {
      openSocket()
    }
  }, [openSocket])

  const joinWith = useCallback((channels: Channels, refresh: boolean) => {
    const lists = {
      twitch: parseChannels(channels.twitch),
      kick: parseChannels(channels.kick),
      x: parseChannels(channels.x),
    }
    const any = PLATFORMS.some((p) => lists[p].length > 0)
    if (!any && !wantedRef.current) return
    wantedRef.current = channels
    setMulti({
      twitch: lists.twitch.length > 1,
      kick: lists.kick.length > 1,
      x: lists.x.length > 1,
    })
    if (any) {
      setJoined(true)
      // resume cumulative uptime if the wire was closed and reopened
      if (!startRef.current) startRef.current = Date.now() - uptimeRef.current * 1000
    }
    sendOrDial({ type: 'join', ...channels, refresh })
  }, [sendOrDial])

  const join = useCallback((channels: Channels) => joinWith(channels, false), [joinWith])
  const refresh = useCallback((channels: Channels) => joinWith(channels, true), [joinWith])

  const close = useCallback(() => {
    if (!wantedRef.current) return
    wantedRef.current = null
    setJoined(false)
    startRef.current = null // freeze the uptime clock at its current value
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'join', twitch: '', kick: '', x: '' }))
    }
  }, [])

  const anyLive = PLATFORMS.some((p) => statuses[p].state === 'connected')

  return { messages, statuses, counts, multi, rate, uptime, joined, anyLive, join, refresh, close }
}
