import { useState } from 'react'
import ConnectBar from './components/ConnectBar'
import EmptyState from './components/EmptyState'
import Feed from './components/Feed'
import Masthead from './components/Masthead'
import SplitView from './components/SplitView'
import Ticker from './components/Ticker'
import TopBar from './components/TopBar'
import { useWire } from './useWire'

export default function App() {
  const wire = useWire()
  const [view, setView] = useState<'unified' | 'split'>('unified')

  return (
    <div className="flex h-full flex-col bg-ink text-bone">
      <TopBar live={wire.anyLive} />
      <Masthead statuses={wire.statuses} />
      <ConnectBar
        joined={wire.joined}
        onJoin={wire.join}
        onRefresh={wire.refresh}
        onClose={wire.close}
        view={view}
        onView={setView}
      />
      <main className="relative min-h-0 flex-1">
        {view === 'unified' ? (
          <Feed messages={wire.messages} multi={wire.multi} />
        ) : (
          <SplitView messages={wire.messages} counts={wire.counts} multi={wire.multi} />
        )}
        {wire.messages.length === 0 && <EmptyState />}
      </main>
      <Ticker rate={wire.rate} counts={wire.counts} uptime={wire.uptime} />
    </div>
  )
}
