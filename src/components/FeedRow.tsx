import { Fragment, memo } from 'react'
import { clockTime } from '../format'
import type { WireMessage } from '../types'
import { PLATFORM_COLOR, PLATFORM_LABEL } from '../types'

const TAG_CLASS = {
  twitch: 'text-twitch bg-twitch/10',
  kick: 'text-kick bg-kick/10',
  x: 'text-xgray bg-xgray/10',
} as const

// Message text and usernames render exclusively through React text nodes —
// never innerHTML — so chat content can't inject markup. Emotes are built as
// <img> elements with the emote code as a plain-text attribute.
function MessageText({ message }: { message: WireMessage }) {
  if (!message.emotes?.length) return <>{message.text}</>
  const byCode = new Map(message.emotes.map((e) => [e.code, e.url]))
  return (
    <>
      {message.text.split(' ').map((token, i) => {
        const url = byCode.get(token)
        return (
          <Fragment key={i}>
            {i > 0 && ' '}
            {url ? (
              <img src={url} alt={token} title={token} className="-my-1 inline-block h-5 align-middle" />
            ) : (
              token
            )}
          </Fragment>
        )
      })}
    </>
  )
}

interface Props {
  message: WireMessage
  showChannel: boolean
}

function FeedRow({ message, showChannel }: Props) {
  return (
    <div className="row-flash flex min-h-8 items-start gap-3 border-b border-hairline px-4 py-1.5 font-mono">
      <span className="shrink-0 text-[11px] leading-5 text-bone-3 tabular-nums">
        {clockTime(message.timestamp)}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        <span
          className={`rounded-[2px] px-1.5 py-px text-[9px] uppercase leading-4 tracking-[0.12em] ${TAG_CLASS[message.platform]}`}
        >
          {PLATFORM_LABEL[message.platform]}
        </span>
        {showChannel && (
          <span className="text-[9px] lowercase leading-4 text-bone-3">{message.channel}</span>
        )}
      </span>
      <span
        className="max-w-[150px] shrink-0 truncate text-[12px] leading-5"
        style={{ color: message.userColor || PLATFORM_COLOR[message.platform] }}
      >
        {message.username}
      </span>
      <span className="min-w-0 flex-1 break-all text-[13px] leading-5 text-bone">
        <MessageText message={message} />
      </span>
    </div>
  )
}

export default memo(FeedRow)
