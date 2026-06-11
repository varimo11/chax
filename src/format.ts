export function clockTime(timestamp: number): string {
  const d = new Date(timestamp)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function duration(totalSeconds: number): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  return `${p(h)}:${p(m)}:${p(s)}`
}

export function zoneTime(timeZone: string | undefined, now: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone, // undefined → browser local time
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now)
}

export function localZoneLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    const city = tz?.split('/').pop()?.replace(/_/g, ' ')
    return city ? city.toUpperCase() : 'LOCAL'
  } catch {
    return 'LOCAL'
  }
}

export function datelineDate(now: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
    .format(now)
    .toUpperCase()
}
