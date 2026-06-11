import { duration } from '../format'
import type { Platform } from '../types'

interface Props {
  rate: number
  counts: Record<Platform, number>
  uptime: number
}

function Separator() {
  return <span className="px-6 text-bone-3">·</span>
}

function TickerContent({ rate, counts, uptime }: Props) {
  const n = (v: number) => v.toLocaleString('en-US')
  return (
    <span className="flex items-center whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.18em] text-bone tabular-nums">
      <span>
        CHAX <span className="text-kick">▲</span> MSG/S {rate.toFixed(1)}
      </span>
      <Separator />
      <span>Twitch {n(counts.twitch)} msgs</span>
      <Separator />
      <span>Kick {n(counts.kick)} msgs</span>
      <Separator />
      <span>X {n(counts.x)} msgs</span>
      <Separator />
      <span>Uptime {duration(uptime)}</span>
      <Separator />
      <span>The Attention Wire</span>
      <Separator />
    </span>
  )
}

export default function Ticker(props: Props) {
  return (
    <div className="h-7 shrink-0 overflow-hidden border-t border-hairline bg-surface">
      <div className="ticker-track flex h-full w-max items-center">
        <TickerContent {...props} />
        <span aria-hidden="true">
          <TickerContent {...props} />
        </span>
      </div>
    </div>
  )
}
