export type Platform = 'twitch' | 'kick' | 'x'

export interface WireEmote {
  code: string
  url: string
}

export interface WireMessage {
  id: string
  platform: Platform
  channel: string
  username: string
  userColor?: string
  text: string
  timestamp: number
  emotes?: WireEmote[]
}

export type AdapterState = 'off' | 'connecting' | 'connected' | 'disconnected'
