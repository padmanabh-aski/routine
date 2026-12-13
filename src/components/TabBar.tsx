import type { ComponentType, SVGProps } from 'react'
import { ChartIcon, GearIcon, ListIcon, SunIcon } from './icons'

export type Tab = 'today' | 'plan' | 'stats' | 'settings'

const TABS: Array<{ id: Tab; label: string; icon: ComponentType<SVGProps<SVGSVGElement>> }> = [
  { id: 'today', label: 'Today', icon: SunIcon },
  { id: 'plan', label: 'Plan', icon: ListIcon },
  { id: 'stats', label: 'Stats', icon: ChartIcon },
  { id: 'settings', label: 'Settings', icon: GearIcon },
]

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav
      className="bg-[var(--surface)] fixed inset-x-0 bottom-0 z-40 border-t"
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
  )
}
