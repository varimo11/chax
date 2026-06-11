import { datelineDate } from '../format'
import type { AdapterState, Platform, PlatformStatus } from '../types'
import { PLATFORMS, PLATFORM_LABEL } from '../types'

const DATELINE = datelineDate(new Date())

const STATE_TEXT: Record<AdapterState, string> = {
  connected: 'ON THE WIRE',
  connecting: 'DIALING',
  disconnected: 'WIRE DOWN',
  off: 'STANDING BY',
}

function StatusDot({ state }: { state: AdapterState }) {
  if (state === 'connected') return <span className="h-1.5 w-1.5 rounded-full bg-kick" />
  if (state === 'connecting') return <span className="dial-dot h-1.5 w-1.5 rounded-full bg-bone-2" />
  if (state === 'disconnected') return <span className="h-1.5 w-1.5 rounded-full bg-wire" />
  return <span className="h-1.5 w-1.5 rounded-full bg-bone-3" />
}

export default function Masthead({ statuses }: { statuses: Record<Platform, PlatformStatus> }) {
  return (
    <header className="shrink-0">
      <div className="boot-mast relative flex items-end justify-between px-6 pb-3 pt-4">
        <div>
          <h1 className="font-serif text-[34px] font-semibold leading-none tracking-[0.14em] text-bone">
            CHAX
          </h1>
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.32em] text-bone-2">
            The Attention Wire — Est. 2026
          </p>
        </div>
        <p className="absolute bottom-3 left-1/2 -translate-x-1/2 font-mono text-[10px] uppercase tracking-[0.25em] text-bone-2 tabular-nums">
          {DATELINE}
        </p>
        <div className="flex flex-col items-end gap-1.5 pb-0.5">
          {PLATFORMS.map((p) => (
            <div
              key={p}
              title={statuses[p].detail}
              className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em]"
            >
              <StatusDot state={statuses[p].state} />
              <span className={statuses[p].state === 'disconnected' ? 'text-wire' : 'text-bone-2'}>
                {PLATFORM_LABEL[p]} — {STATE_TEXT[statuses[p].state]}
              </span>
            </div>
          ))}
        </div>
      </div>
      {/* double-rule, broadsheet nameplate style: 1px line, 2px gap, 1px line */}
      <div className="boot-rule mx-0 h-[4px] border-y border-bone" />
    </header>
  )
}
