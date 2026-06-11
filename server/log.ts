// wire-desk log format: single line, timestamped, uppercase tag
//   21:04:12 [TWITCH] ON THE WIRE — xqc

const ts = () => new Date().toTimeString().slice(0, 8)

export function log(tag: string, message: string) {
  console.log(`${ts()} [${tag.toUpperCase()}] ${message}`)
}
