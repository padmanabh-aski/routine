import type { ComponentType, SVGProps } from 'react'
import { ChartIcon, GearIcon, ListIcon, SunIcon } from './icons'
import { useStore } from '../store/AppStore'

export type Tab = 'today' | 'plan' | 'stats' | 'settings'

const TABS: Array<{ id: Tab; label: string; icon: ComponentType<SVGProps<SVGSVGElement>> }> = [
  { id: 'today', label: 'Today', icon: SunIcon },
  { id: 'plan', label: 'Plan', icon: ListIcon },
  { id: 'stats', label: 'Stats', icon: ChartIcon },
  { id: 'settings', label: 'Settings', icon: GearIcon },
]

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <>
      {/* Desktop: a top bar, because a bottom tab bar reads as “phone” on a wide screen. */}
      <nav
        className="sticky top-0 z-40 hidden border-b md:block"
        style={{
          borderColor: 'var(--border)',
          background: 'color-mix(in srgb, var(--bg) 88%, transparent)',
          backdropFilter: 'blur(14px)',
        }}
        aria-label="Main"
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-1 px-6">
          <span className="mr-4 text-[15px] font-semibold tracking-tight">Routine</span>
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange(id)}
                aria-current={active ? 'page' : undefined}
                className="flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-medium transition"
                style={{
                  background: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--muted)',
                }}
              >
                <Icon width={17} height={17} strokeWidth={active ? 2.1 : 1.7} />
                {label}
              </button>
            )
          })}
          <SyncDot />
        </div>
      </nav>

      {/* Phone: the bottom bar stays put and respects the home indicator. */}
      <nav
        className="bg-[var(--surface)] fixed inset-x-0 bottom-0 z-40 border-t md:hidden"
        style={{ borderColor: 'var(--border)' }}
        aria-label="Main"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 pb-[env(safe-area-inset-bottom)]">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange(id)}
                aria-current={active ? 'page' : undefined}
                className="flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition"
                style={{ color: active ? 'var(--accent)' : 'var(--muted)' }}
              >
                <Icon width={21} height={21} strokeWidth={active ? 2.1 : 1.7} />
                {label}
              </button>
            )
          })}
        </div>
      </nav>
    </>
  )
}

function SyncDot() {
  const { sync } = useStore()
  if (!sync.code) return null
  const color = sync.status === 'error' ? 'var(--danger)' : sync.status === 'syncing' ? 'var(--warn)' : 'var(--good)'
  const label =
    sync.status === 'error'
      ? `Sync problem: ${sync.error ?? 'unknown error'}`
      : sync.status === 'syncing'
        ? 'Syncing…'
        : `Synced ${sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleTimeString() : 'on this device'}`
  return (
    <span className="ml-auto flex items-center gap-1.5" title={label}>
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ background: color, animation: sync.status === 'syncing' ? 'pulse 1.2s ease-in-out infinite' : undefined }}
      />
      <span className="muted text-[11px]">Synced</span>
    </span>
  )
}
