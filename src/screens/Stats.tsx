import { useMemo, useState } from 'react'
import { addDays, dateKey, dayTypeOf, formatDateShort } from '../lib/time'
import type { DayLog } from '../types'
import { useStore } from '../store/AppStore'

type Range = 7 | 30

interface DayStat {
  date: Date
  key: string
  log: DayLog | undefined
  planned: number
  done: number
  ratio: number
  tracked: boolean
}

function ratioOf(log: DayLog | undefined): { planned: number; done: number } {
  if (!log) return { planned: 0, done: 0 }
  const planned = log.planned || Object.keys(log.marks).length
  const done = Object.values(log.marks).filter((status) => status === 'done').length
  return { planned, done }
}

function computeStreak(logs: Record<string, DayLog>): number {
  let streak = 0
  let cursor = new Date()
  for (let i = 0; i < 365; i += 1) {
    const log = logs[dateKey(cursor)]
    if (log) {
      const { planned, done } = ratioOf(log)
      if (planned > 0 && done / planned >= 0.8) streak += 1
      else if (i > 0) break
    }
    cursor = addDays(cursor, -1)
  }
  return streak
}

export function Stats() {
  const { data } = useStore()
  const [range, setRange] = useState<Range>(7)
  const { logs, routine } = data

  const days = useMemo<DayStat[]>(() => {
    const today = new Date()
    return Array.from({ length: range }, (_, index) => {
      const date = addDays(today, -(range - 1 - index))
      const key = dateKey(date)
      const log = logs[key]
      const dayType = data.overrides[key] ?? dayTypeOf(date)
      const fallbackPlanned = routine[dayType].length
      const { planned, done } = ratioOf(log)
      const plannedTotal = planned || fallbackPlanned
      return {
        date,
        key,
        log,
        planned: plannedTotal,
        done,
        ratio: plannedTotal > 0 ? done / plannedTotal : 0,
        tracked: Boolean(log),
      }
    })
  }, [logs, range, routine, data.overrides])

  const tracked = days.filter((day) => day.tracked)
  const totalDone = tracked.reduce((sum, day) => sum + day.done, 0)
  const totalPlanned = tracked.reduce((sum, day) => sum + day.planned, 0)
  const adherence = totalPlanned > 0 ? totalDone / totalPlanned : 0
  const keptDays = tracked.filter((day) => day.planned > 0 && day.ratio >= 0.8).length
  const streak = computeStreak(logs)

  const titleById = new Map<string, string>()
  for (const dayType of ['weekday', 'weekend'] as const) {
    for (const block of routine[dayType]) titleById.set(block.id, block.title)
  }
  const skippedCounts = new Map<string, number>()
  for (const log of Object.values(logs)) {
    for (const [id, status] of Object.entries(log.marks)) {
      if (status === 'skipped') skippedCounts.set(id, (skippedCounts.get(id) ?? 0) + 1)
    }
  }
  const mostSkipped = [...skippedCounts.entries()].sort((a, b) => b[1] - a[1])[0]

  return (
    <div className="space-y-4 md:mx-auto md:max-w-3xl">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="muted text-[11px] font-semibold tracking-wider uppercase">Stats</p>
          <h1 className="mt-0.5 text-[22px] font-semibold tracking-tight">How it’s going</h1>
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-xl p-1" style={{ background: 'var(--surface-2)' }}>
          {([7, 30] as Range[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRange(value)}
              className="rounded-lg px-2.5 py-1 text-xs font-medium transition"
              style={{
                background: range === value ? 'var(--surface)' : 'transparent',
                color: range === value ? 'var(--text)' : 'var(--muted)',
              }}
            >
              {value}d
            </button>
          ))}
        </div>
      </header>

      {tracked.length === 0 ? (
        <section className="card p-6 text-center">
          <h2 className="text-lg font-semibold">No check-ins yet</h2>
          <p className="muted mx-auto mt-1 max-w-[32ch] text-sm">
            Check off blocks on the Today screen and your streak, adherence and honest weak spots will show up here.
          </p>
        </section>
      ) : (
        <>
          <section className="card p-5">
            <div className="flex items-end justify-between">
              <div>
                <p className="muted text-[11px] font-semibold tracking-wider uppercase">Adherence</p>
                <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">
                  {Math.round(adherence * 100)}%
                </p>
              </div>
              <p className="muted pb-1 text-xs tabular-nums">
                {totalDone} of {totalPlanned} blocks
              </p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full" style={{ background: 'var(--surface-2)' }}>
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${Math.round(adherence * 100)}%`,
                  background: adherence >= 0.8 ? 'var(--good)' : adherence >= 0.4 ? 'var(--warn)' : 'var(--danger)',
                }}
              />
            </div>
            <p className="muted mt-3 text-[11px]">
              Days without a check-in are skipped, not counted against you.
            </p>
          </section>

          <div className="grid grid-cols-3 gap-2">
            <Tile label="Streak" value={`${streak}`} suffix={streak === 1 ? 'day' : 'days'} />
            <Tile label="Kept" value={`${keptDays}`} suffix={`of ${tracked.length}`} />
            <Tile label="Blocks" value={`${totalDone}`} suffix="done" />
          </div>

          <section className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Last {range} days</h2>
              <p className="muted text-[11px]">80% = kept</p>
            </div>
            <div className="mt-4 flex h-24 items-end gap-[3px]">
              {days.map((day) => {
                const color =
                  day.ratio >= 0.8 ? 'var(--good)' : day.ratio >= 0.4 ? 'var(--warn)' : 'var(--danger)'
                return (
                  <div
                    key={day.key}
                    className="relative h-full flex-1 overflow-hidden rounded-[3px]"
                    style={{ background: 'color-mix(in srgb, var(--surface-2) 70%, transparent)' }}
                    title={`${formatDateShort(day.date)} · ${day.tracked ? `${Math.round(day.ratio * 100)}%` : 'no check-in'}`}
                  >
                    {day.tracked ? (
                      <div
                        className="absolute inset-x-0 bottom-0 rounded-t-[3px] transition-[height] duration-500"
                        style={{ height: `${Math.max(5, day.ratio * 100)}%`, background: color }}
                      />
                    ) : (
                      <div className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: 'var(--border)' }} />
                    )}
                  </div>
                )
              })}
            </div>
            <div className="muted mt-2 flex justify-between text-[10px]">
              <span>{formatDateShort(days[0].date)}</span>
              <span>{formatDateShort(days[days.length - 1].date)}</span>
            </div>
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-semibold">Most skipped</h2>
            {mostSkipped ? (
              <div className="mt-2 flex items-center justify-between gap-3">
                <p className="text-sm">{titleById.get(mostSkipped[0]) ?? 'A block you removed'}</p>
                <span className="pill shrink-0">{mostSkipped[1]}×</span>
              </div>
            ) : (
              <p className="muted mt-1 text-sm">Nothing skipped so far. Suspiciously good.</p>
            )}
            {mostSkipped && (
              <p className="muted mt-2 text-[11px] leading-relaxed">
                Worth a look: is that block too long, badly timed, or something you don’t actually want to do?
              </p>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="px-1 text-sm font-semibold">Recent notes</h2>
            {Object.values(logs)
              .filter((log) => log.note)
              .sort((a, b) => (a.date < b.date ? 1 : -1))
              .slice(0, 5)
              .map((log) => (
                <div key={log.date} className="card px-4 py-3">
                  <p className="muted text-[11px] font-medium">{formatDateShort(new Date(`${log.date}T12:00:00`))}</p>
                  <p className="mt-0.5 text-sm">{log.note}</p>
                </div>
              ))}
            {Object.values(logs).every((log) => !log.note) && (
              <p className="muted px-1 text-xs">Add a line at the bottom of the Today screen.</p>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function Tile({ label, value, suffix }: { label: string; value: string; suffix: string }) {
  return (
    <div className="card px-3 py-3">
      <p className="muted text-[10px] font-semibold tracking-wider uppercase">{label}</p>
      <p className="mt-1 text-xl leading-none font-semibold tabular-nums">{value}</p>
      <p className="muted mt-0.5 text-[10px]">{suffix}</p>
    </div>
  )
}
