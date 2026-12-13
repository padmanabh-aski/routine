import { useEffect } from 'react'
import { scheduleState } from '../lib/schedule'
import { dateKey, dayTypeOf, formatDuration, formatTime, minutesOfDay } from '../lib/time'
import { showNotification } from '../lib/notify'
import { useStore } from '../store/AppStore'

const FIRED_KEY = 'routine:fired'

type FiredMap = Record<string, string[]>

function readFired(): FiredMap {
  try {
    const raw = localStorage.getItem(FIRED_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return typeof parsed === 'object' && parsed !== null ? (parsed as FiredMap) : {}
  } catch {
    return {}
  }
}

function hasFired(date: string, key: string): boolean {
  return (readFired()[date] ?? []).includes(key)
}

function rememberFired(date: string, key: string): void {
  try {
    const all = readFired()
    const list = new Set(all[date] ?? [])
    list.add(key)
    all[date] = [...list]
    const dates = Object.keys(all).sort()
    // Keep only the most recent week of keys.
    for (const stale of dates.slice(0, Math.max(0, dates.length - 7))) delete all[stale]
    localStorage.setItem(FIRED_KEY, JSON.stringify(all))
  } catch {
    // Ignore storage failures; worst case a reminder repeats after reload.
  }
}

/**
 * Fires the "starts in N minutes" and "starting now" notifications while the app is running.
 * Reminders for when the app is closed come from the calendar export instead.
 */
export function ReminderEngine() {
  const { ready, data } = useStore()
  const { routine, overrides, settings } = data

  useEffect(() => {
    if (!ready) return
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return

    const check = () => {
      const now = new Date()
      const date = dateKey(now)
      const dayType = overrides[date] ?? dayTypeOf(now)
      const blocks = routine[dayType]
      if (blocks.length === 0) return

      const nowMinutes = minutesOfDay(now)
      const state = scheduleState(blocks, nowMinutes)
      const range = (start: number, end: number) => `${formatTime(start, settings.hour12)} – ${formatTime(end, settings.hour12)}`

      if (state.next && state.untilNext !== null && state.untilNext > 0) {
        const lead = state.next.reminderLeadMin ?? settings.leadMinutes
        const key = `pre:${state.next.id}`
        if (lead > 0 && state.untilNext <= lead && !hasFired(date, key)) {
          rememberFired(date, key)
          void showNotification(
            `${state.next.title} in ${formatDuration(state.untilNext)}`,
            range(state.next.start, state.next.end),
            key,
          )
        }
      }

      if (state.current && nowMinutes - state.current.start <= 2) {
        const key = `start:${state.current.id}`
        if (!hasFired(date, key)) {
          rememberFired(date, key)
          void showNotification(`${state.current.title} — now`, range(state.current.start, state.current.end), key)
        }
      }
    }

    check()
    const timer = window.setInterval(check, 15_000)
    const onVisible = () => {
      if (!document.hidden) check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [ready, routine, overrides, settings])

  return null
}
