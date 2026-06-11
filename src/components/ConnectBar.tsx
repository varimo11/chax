import { useEffect, useRef, useState } from 'react'
import type { Channels } from '../types'

interface Props {
  joined: boolean
  onJoin: (channels: Channels) => void
  onRefresh: (channels: Channels) => void
  onClose: () => void
  view: 'unified' | 'split'
  onView: (view: 'unified' | 'split') => void
}

const FIELDS: { key: keyof Channels; placeholder: string }[] = [
  { key: 'twitch', placeholder: 'twitch channel' },
  { key: 'kick', placeholder: 'kick channel' },
  { key: 'x', placeholder: 'x handle' },
]

const MAX_STACK = 3
const ROW_PX = 30 // vertical rhythm of one stacked input row

// `npm run demo` runs vite in demo mode (VITE_CHAX_DEMO=1 via .env.demo),
// pre-filling high-traffic channels so a judge is one click from a full wire.
// `npm run dev` never sets the flag — inputs always start empty.
const DEMO_STACKS: Record<keyof Channels, string[]> = {
  twitch: ['kaicenat', 'xqc', 'jynxzi'],
  kick: ['adinross'],
  x: ['marketbubble'],
}

const EMPTY_STACKS: Record<keyof Channels, string[]> = { twitch: [''], kick: [''], x: [''] }

export default function ConnectBar({ joined, onJoin, onRefresh, onClose, view, onView }: Props) {
  const [stacks, setStacks] = useState<Record<keyof Channels, string[]>>(() =>
    import.meta.env.VITE_CHAX_DEMO === '1' ? DEMO_STACKS : EMPTY_STACKS,
  )
  const pendingFocus = useRef<string | null>(null)

  useEffect(() => {
    pendingFocus.current = null
  })

  const toChannels = (): Channels => ({
    twitch: stacks.twitch.join(', '),
    kick: stacks.kick.join(', '),
    x: stacks.x.join(', '),
  })

  const submit = () => onJoin(toChannels())

  const setValue = (key: keyof Channels, idx: number, value: string) =>
    setStacks((s) => ({ ...s, [key]: s[key].map((v, i) => (i === idx ? value : v)) }))

  const addInput = (key: keyof Channels) =>
    setStacks((s) => {
      if (s[key].length >= MAX_STACK) return s
      pendingFocus.current = `${key}-${s[key].length}`
      return { ...s, [key]: [...s[key], ''] }
    })

  const removeInput = (key: keyof Channels, idx: number) =>
    setStacks((s) => ({ ...s, [key]: s[key].filter((_, i) => i !== idx) }))

  // the stacks hang below the bar in absolute rows — grow the bar to fit
  const extraRows = Math.max(...FIELDS.map(({ key }) => stacks[key].length)) - 1

  const inputClass =
    'w-full border-b border-hairline bg-transparent pb-1.5 font-mono text-[12px] text-bone outline-none transition-colors placeholder:text-bone-3 focus:border-bone'
  const glyphClass =
    'px-0.5 font-mono text-[11px] leading-none text-bone-3 transition-colors hover:text-bone focus:outline-none'

  return (
    <div
      className="boot-late flex shrink-0 flex-wrap items-end gap-x-6 gap-y-3 border-b border-hairline px-6 pt-3.5"
      style={{ paddingBottom: 14 + extraRows * ROW_PX }}
    >
      {FIELDS.map(({ key, placeholder }) => {
        const stack = stacks[key]
        const full = stack.length >= MAX_STACK
        return (
          <div key={key} className="relative w-44">
            <input
              value={stack[0]}
              onChange={(e) => setValue(key, 0, e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder={placeholder}
              spellCheck={false}
              autoComplete="off"
              className={`${inputClass} pr-5`}
            />
            {stack.slice(1).map((value, i) => {
              const idx = i + 1
              const last = idx === stack.length - 1
              return (
                <div
                  key={idx}
                  className="input-reveal absolute left-0 right-0"
                  style={{ top: idx * ROW_PX }}
                >
                  <input
                    value={value}
                    onChange={(e) => setValue(key, idx, e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && submit()}
                    autoFocus={pendingFocus.current === `${key}-${idx}`}
                    spellCheck={false}
                    autoComplete="off"
                    className={`${inputClass} pr-9`}
                  />
                  <button
                    tabIndex={-1}
                    aria-label="remove channel"
                    onClick={() => removeInput(key, idx)}
                    className={`absolute bottom-1 right-4 ${glyphClass}`}
                  >
                    ×
                  </button>
                  {last && (
                    <button
                      tabIndex={-1}
                      aria-label="add channel"
                      onClick={() => addInput(key)}
                      className={`absolute bottom-1 right-0 transition-opacity duration-150 ${glyphClass} ${
                        full ? 'pointer-events-none opacity-0' : ''
                      }`}
                    >
                      +
                    </button>
                  )}
                </div>
              )
            })}
            {stack.length === 1 && (
              <button
                tabIndex={-1}
                aria-label="add channel"
                onClick={() => addInput(key)}
                className={`absolute bottom-1 right-0 ${glyphClass}`}
              >
                +
              </button>
            )}
          </div>
        )
      })}
      <button
        onClick={joined ? onClose : submit}
        className="border border-bone px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.22em] text-bone transition-colors hover:bg-bone hover:text-ink focus:outline-none focus-visible:bg-bone focus-visible:text-ink"
      >
        {joined ? 'Close the Wire' : 'Open the Wire'}
      </button>
      {joined && (
        <button
          aria-label="redial all channels"
          onClick={() => onRefresh(toChannels())}
          className="border border-bone px-2.5 py-1.5 font-mono text-[11px] leading-none text-bone transition-colors hover:bg-bone hover:text-ink focus:outline-none focus-visible:bg-bone focus-visible:text-ink"
        >
          ↻
        </button>
      )}
      <div className="ml-auto flex items-center gap-3 pb-1 font-mono text-[10px] uppercase tracking-[0.2em]">
        <button
          onClick={() => onView('unified')}
          className={`focus:outline-none ${view === 'unified' ? 'text-bone' : 'text-bone-3 transition-colors hover:text-bone-2'}`}
        >
          Unified
        </button>
        <span className="text-bone-3">/</span>
        <button
          onClick={() => onView('split')}
          className={`focus:outline-none ${view === 'split' ? 'text-bone' : 'text-bone-3 transition-colors hover:text-bone-2'}`}
        >
          Split
        </button>
      </div>
    </div>
  )
}
