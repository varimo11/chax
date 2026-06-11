import { useMemo } from 'react'
import type { Platform, WireMessage } from '../types'
import { PLATFORMS, PLATFORM_LABEL } from '../types'
import Feed from './Feed'

interface Props {
  messages: WireMessage[]
  counts: Record<Platform, number>
  multi: Record<Platform, boolean>
}

export default function SplitView({ messages, counts, multi }: Props) {
  const byPlatform = useMemo(() => {
    const map: Record<Platform, WireMessage[]> = { twitch: [], kick: [], x: [] }
    for (const m of messages) map[m.platform].push(m)
    return map
  }, [messages])

  return (
    <div className="flex h-full divide-x divide-hairline">
      {PLATFORMS.map((p) => (
        <div key={p} className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-10 shrink-0 items-baseline justify-between border-b border-hairline px-4">
            <span className="font-serif text-[16px] font-semibold tracking-[0.1em] text-bone">
              {PLATFORM_LABEL[p]}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-bone-2 tabular-nums">
              {counts[p].toLocaleString('en-US')} msgs
            </span>
          </div>
          <div className="min-h-0 flex-1">
            <Feed messages={byPlatform[p]} multi={multi} />
          </div>
        </div>
      ))}
    </div>
  )
}
