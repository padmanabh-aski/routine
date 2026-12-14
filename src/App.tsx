import { useEffect, useState } from 'react'
import { AppProvider, useStore } from './store/AppStore'
import { ReminderEngine } from './components/ReminderEngine'
import { TabBar, type Tab } from './components/TabBar'
import { Today } from './screens/Today'
import { Plan } from './screens/Plan'
import { Stats } from './screens/Stats'
import { Settings } from './screens/Settings'

function Shell() {
  const { ready } = useStore()
  const [tab, setTab] = useState<Tab>('today')

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [tab])

  if (!ready) return <Splash />

  return (
    <div className="min-h-dvh">
      <TabBar tab={tab} onChange={setTab} />
      <main className="mx-auto w-full max-w-md px-4 pt-[calc(env(safe-area-inset-top)+20px)] pb-32 md:max-w-5xl md:px-6 md:pt-7 md:pb-14">
        {tab === 'today' && <Today onNavigate={setTab} />}
        {tab === 'plan' && <Plan onNavigate={setTab} />}
        {tab === 'stats' && <Stats />}
        {tab === 'settings' && <Settings />}
      </main>
      <ReminderEngine />
    </div>
  )
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="text-center">
        <div
          className="mx-auto h-14 w-14 animate-spin rounded-full border-[3px] border-transparent"
          style={{ borderTopColor: 'var(--accent)', borderRightColor: 'var(--accent)' }}
        />
        <p className="muted mt-4 text-sm">Loading your routine…</p>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
