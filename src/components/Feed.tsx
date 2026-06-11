import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { Platform, WireMessage } from '../types'
import FeedRow from './FeedRow'

const PIN_THRESHOLD = 48

interface Props {
  messages: WireMessage[]
  multi: Record<Platform, boolean>
}

export default function Feed({ messages, multi }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState(true)
  const pinnedRef = useRef(true)

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && pinnedRef.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < PIN_THRESHOLD
    pinnedRef.current = atBottom
    setPinned(atBottom)
  }, [])

  // scroll events fire async, so a message flush could autoscroll and undo an
  // upward scroll before onScroll runs — unpin synchronously on upward wheel
  const onWheel = useCallback((e: React.WheelEvent) => {
    if (e.deltaY < 0) {
      pinnedRef.current = false
      setPinned(false)
    }
  }, [])

  const jumpToLatest = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    pinnedRef.current = true
    setPinned(true)
    el.scrollTop = el.scrollHeight
  }, [])

  return (
    <div className="relative h-full min-h-0">
      <div ref={scrollRef} onScroll={onScroll} onWheel={onWheel} className="h-full overflow-y-auto">
        {messages.map((m) => (
          <FeedRow key={m.id} message={m} showChannel={multi[m.platform]} />
        ))}
      </div>
      {!pinned && (
        <button
          onClick={jumpToLatest}
          className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-bone px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-ink"
        >
          ↓ Latest
        </button>
      )}
    </div>
  )
}
