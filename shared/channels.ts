// Channel input normalisation, shared by client and server.
// Accepts bare names ("xqc"), @/# prefixes, and full URLs
// ("https://www.twitch.tv/xqc?si=abc", "kick.com/sxb", "x.com/@handle").

export function normalizeChannel(raw: string): string {
  let s = raw.trim().replace(/^[@#]/, '')
  s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '')
  s = s.split('?')[0].split('#')[0]
  if (s.includes('/')) {
    const parts = s.split('/').filter(Boolean)
    s = (parts[0]?.includes('.') ? parts[1] : parts[parts.length - 1]) ?? ''
  }
  return s.replace(/^[@#]/, '').toLowerCase().replace(/[^a-z0-9_.\-]/g, '')
}

const MAX_CHANNELS_PER_PLATFORM = 4

export function parseChannels(raw: string | undefined): string[] {
  if (!raw) return []
  const out: string[] = []
  for (const part of raw.split(/[,\s]+/)) {
    const channel = normalizeChannel(part)
    if (channel && !out.includes(channel)) out.push(channel)
    if (out.length === MAX_CHANNELS_PER_PLATFORM) break
  }
  return out
}
