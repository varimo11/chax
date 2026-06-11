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

export interface PlatformStatus {
  state: AdapterState
  detail?: string
}

export interface Channels {
  twitch: string
  kick: string
  x: string
}

export const PLATFORMS: Platform[] = ['twitch', 'kick', 'x']

export const PLATFORM_LABEL: Record<Platform, string> = {
  twitch: 'TWITCH',
  kick: 'KICK',
  x: 'X',
}

export const PLATFORM_COLOR: Record<Platform, string> = {
  twitch: '#8B5FBF',
  kick: '#4FC75A',
  x: '#E7E9EA',
}
