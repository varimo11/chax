import { useEffect, useState } from 'react'
import { localZoneLabel, zoneTime } from '../format'

const LOCAL_LABEL = localZoneLabel()

export default function TopBar({ live }: { live: boolean }) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  return (
    <div className="boot-late relative flex h-8 shrink-0 items-center justify-between border-b border-hairline px-4 font-mono text-[10px] uppercase tracking-[0.25em] text-bone-2 tabular-nums">
      <span>{LOCAL_LABEL} {zoneTime(undefined, now)}</span>
      <span className="absolute left-1/2 flex -translate-x-1/2 items-center gap-2">
        {live && (
          <>
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-wire" />
            <span className="text-bone">Live</span>
          </>
        )}
      </span>
      <span>New York {zoneTime('America/New_York', now)}</span>
    </div>
  )
}
