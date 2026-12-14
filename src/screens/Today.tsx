import { useState } from 'react'
import { CATEGORIES, findGaps, scheduleState, sortBlocks } from '../lib/schedule'
import { TEMPLATES } from '../lib/templates'
import { newId } from '../lib/id'
import {
  countdownUnit,
  dateKey,
  dayTypeOf,
  formatCountdown,
  formatDateLabel,
  formatDuration,
  formatTime,
  minutesOfDay,
} from '../lib/time'
import type { Block, MarkStatus } from '../types'
import { useStore } from '../store/AppStore'
import { useNow } from '../store/useNow'
import { BlockSheet } from '../components/BlockSheet'
import { CountdownRing } from '../components/CountdownRing'
import { ArrowRightIcon, CheckIcon, PlusIcon, XIcon } from '../components/icons'
import type { Tab } from '../components/TabBar'

export function Today({ onNavigate }: { onNavigate: (tab: Tab) => void }) {
  const { data, markBlock, setNote, setOverride, upsertBlock, removeBlock, applyTemplate } = useStore()
  const now = useNow(1000)
  const [editing, setEditing] = useState<{ block: Block; isNew: boolean } | null>(null)

  const date = dateKey(now)
  const natural = dayTypeOf(now)
  const todayType = data.overrides[date] ?? natural
  const blocks = data.routine[todayType]
  const nowMinutes = minutesOfDay(now)
  const state = scheduleState(blocks, nowMinutes)
  const log = data.logs[date]
  const marks = log?.marks ?? {}
  const hour12 = data.settings.hour12

  const doneCount = Object.values(marks).filter((status) => status === 'done').length
  const skippedCount = Object.values(marks).filter((status) => status === 'skipped').length

  const toggleDayType = () => {
    if (todayType !== natural) setOverride(date, null)
    else setOverride(date, natural === 'weekday' ? 'weekend' : 'weekday')
  }

  const setStatus = (block: Block, status: MarkStatus) => {
    const current = marks[block.id]
    markBlock(date, todayType, block.id, current === status ? null : status, blocks.length)
  }

  const cycleStatus = (block: Block) => {
    const current = marks[block.id]
    const next: MarkStatus | null = current === undefined ? 'done' : current === 'done' ? 'skipped' : null
    markBlock(date, todayType, block.id, next, blocks.length)
  }

  const openBlock = (block: Block) => setEditing({ block, isNew: false })

  const startNewBlock = (start: number, end: number) => {
    setEditing({
      block: { id: newId(), start, end, title: '', category: 'focus' },
      isNew: true,
    })
  }

  const currentStatus = state.current ? marks[state.current.id] : undefined

  const rows: Array<{ kind: 'block'; block: Block } | { kind: 'gap'; start: number; end: number }> = []
  let cursor: number | null = null
  for (const block of sortBlocks(blocks)) {
    if (cursor !== null && block.start - cursor >= 15) rows.push({ kind: 'gap', start: cursor, end: block.start })
    rows.push({ kind: 'block', block })
    cursor = cursor === null ? block.end : Math.max(cursor, block.end)
  }
  const trailingGaps = findGaps(blocks)

  return (
    <div
      className={
        blocks.length > 0
          ? 'space-y-4 md:grid md:grid-cols-[minmax(0,1fr)_340px] md:items-start md:gap-6 md:space-y-0'
          : 'space-y-4'
      }
    >
      <header className="flex items-start justify-between gap-3 md:col-span-2">
        <div className="min-w-0">
          <p className="muted text-[11px] font-semibold tracking-wider uppercase">Today</p>
          <h1 className="mt-0.5 truncate text-[22px] font-semibold tracking-tight">{formatDateLabel(now)}</h1>
        </div>
        <button type="button" className="pill shrink-0 active:scale-95" onClick={toggleDayType}>
          {todayType === 'weekday' ? 'Weekday' : 'Weekend'}
          <span className="muted">{todayType === natural ? '⇄' : '↺'}</span>
        </button>
      </header>

      <div className="space-y-4 md:order-2 md:sticky md:top-20">
      {blocks.length === 0 ? (
        <section className="card p-6 text-center md:mx-auto md:max-w-md">
          <div
            className="mx-auto grid h-12 w-12 place-items-center rounded-2xl"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <PlusIcon />
          </div>
          <h2 className="mt-3 text-lg font-semibold">No {todayType} plan yet</h2>
          <p className="muted mx-auto mt-1 max-w-[26ch] text-sm">
            Build a routine once — it repeats every {todayType === 'weekday' ? 'weekday' : 'weekend'}.
          </p>
          <button type="button" className="btn btn-primary mt-4 w-full" onClick={() => onNavigate('plan')}>
            Build your routine
          </button>
          <div className="mt-3 space-y-2">
            {TEMPLATES.filter((template) => template.dayType === todayType).map((template) => (
              <button
                key={template.id}
                type="button"
                className="btn btn-soft w-full justify-between text-left"
                onClick={() => applyTemplate(todayType, template.id)}
              >
                <span>
                  <span className="block text-sm font-medium">{template.name}</span>
                  <span className="muted block text-[11px]">{template.description}</span>
                </span>
                <ArrowRightIcon width={16} height={16} className="shrink-0" />
              </button>
            ))}
          </div>
        </section>
      ) : state.current ? (
        <section
          className="card overflow-hidden p-5"
          style={{ boxShadow: '0 18px 40px -24px rgba(15, 23, 42, 0.45)' }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider uppercase">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: CATEGORIES[state.current.category].color }}
                />
                <span style={{ color: CATEGORIES[state.current.category].color }}>
                  {CATEGORIES[state.current.category].label}
                </span>
                <span className="muted font-medium">· now</span>
              </div>
              <h2 className="mt-1.5 text-2xl leading-tight font-semibold tracking-tight">
                {state.current.title}
              </h2>
              <p className="muted mt-0.5 text-sm tabular-nums">
                {formatTime(state.current.start, hour12)} – {formatTime(state.current.end, hour12)}
              </p>
              {state.current.details && (
                <p className="mt-2.5 line-clamp-3 text-sm leading-snug">{state.current.details}</p>
              )}
            </div>
            <CountdownRing
              progress={state.progress}
              color={CATEGORIES[state.current.category].color}
              value={formatCountdown(state.remaining ?? 0)}
              unit={countdownUnit(state.remaining ?? 0)}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="btn"
              style={
                currentStatus === 'done'
                  ? { background: 'var(--good)', color: '#04140f' }
                  : { background: 'var(--surface-2)' }
              }
              onClick={() => setStatus(state.current!, 'done')}
            >
              <CheckIcon width={17} height={17} />
              {currentStatus === 'done' ? 'Done' : 'Mark done'}
            </button>
            <button
              type="button"
              className="btn"
              style={
                currentStatus === 'skipped'
                  ? {
                      background: 'color-mix(in srgb, var(--warn) 16%, transparent)',
                      color: 'var(--warn)',
                      boxShadow: 'inset 0 0 0 1px var(--warn)',
                    }
                  : { background: 'var(--surface-2)' }
              }
              onClick={() => setStatus(state.current!, 'skipped')}
            >
              <XIcon width={15} height={15} />
              {currentStatus === 'skipped' ? 'Skipped' : 'Skip'}
            </button>
          </div>
        </section>
      ) : state.next ? (
        <section className="card p-5">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="muted text-[11px] font-semibold tracking-wider uppercase">Free time</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight">
                Until {formatTime(state.next.start, hour12)}
              </h2>
              <p className="muted mt-1 truncate text-sm">
                Next: {state.next.title} · {formatDuration(state.next.end - state.next.start)}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-3xl font-semibold tabular-nums">{formatCountdown(state.untilNext ?? 0)}</p>
              <p className="muted text-[11px]">{countdownUnit(state.untilNext ?? 0)}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-soft mt-4 w-full"
            onClick={() => startNewBlock(nowMinutes, Math.min(nowMinutes + 30, state.next!.start))}
          >
            <PlusIcon width={16} height={16} /> Fill part of this gap
          </button>
        </section>
      ) : (
        <section className="card p-6 text-center md:mx-auto md:max-w-md">
          <p className="muted text-[11px] font-semibold tracking-wider uppercase">Day complete</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">
            {doneCount} of {blocks.length} done
          </h2>
          <p className="muted mt-1 text-sm">
            {skippedCount > 0 ? `${skippedCount} skipped · ` : ''}
            {doneCount === blocks.length ? 'Everything kept. See you tomorrow.' : 'Good enough is good.'}
          </p>
        </section>
      )}

      {state.current && state.next && (
        <section className="card flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="muted text-[10px] font-semibold tracking-wider uppercase">Next</p>
            <p className="mt-0.5 truncate text-sm font-medium">{state.next.title}</p>
            <p className="muted text-xs tabular-nums">
              {formatTime(state.next.start, hour12)} – {formatTime(state.next.end, hour12)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-lg font-semibold tabular-nums">
              {state.untilNext === 0 ? 'now' : formatDuration(state.untilNext ?? 0)}
            </p>
            <p className="muted text-[11px]">to go</p>
          </div>
        </section>
      )}
      </div>

      <div className="space-y-4 md:order-1">
      {blocks.length > 0 && (
        <section>
          <div className="mb-1 flex items-end justify-between px-1">
            <h2 className="text-sm font-semibold">Today’s plan</h2>
            <p className="muted text-xs">
              {formatDuration(blocks.reduce((sum, block) => sum + (block.end - block.start), 0))} planned
            </p>
          </div>
          <div className="overflow-hidden">
            {rows.map((row, index) =>
              row.kind === 'gap' ? (
                <button
                  key={`gap-${row.start}`}
                  type="button"
                  onClick={() => startNewBlock(row.start, Math.min(row.end, row.start + 60))}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left"
                >
                  <span
                    className={`muted shrink-0 text-right text-[10px] whitespace-nowrap tabular-nums ${hour12 ? 'w-[62px]' : 'w-11'}`}
                  >
                    {formatTime(row.start, hour12)}
                  </span>
                  <span className="h-px flex-1 border-t border-dashed" style={{ borderColor: 'var(--border)' }} />
                  <span className="muted text-[10px]">free {formatDuration(row.end - row.start)}</span>
                </button>
              ) : (
                <BlockRow
                  key={row.block.id}
                  block={row.block}
                  status={marks[row.block.id]}
                  isCurrent={state.current?.id === row.block.id}
                  hour12={hour12}
                  isLast={index === rows.length - 1}
                  onOpen={() => openBlock(row.block)}
                  onToggle={() => cycleStatus(row.block)}
                />
              ),
            )}
            {trailingGaps.length > 0 && state.next === null && (
              <div className="muted px-3 py-2 text-center text-[11px]">Rest of the day is yours.</div>
            )}
          </div>
        </section>
      )}

      {blocks.length > 0 && (
        <section className="card p-3">
          <label className="label px-1" htmlFor="day-note">
            Note for today
          </label>
          <textarea
            id="day-note"
            className="field min-h-16 resize-none border-0 bg-transparent px-1 focus:border-0"
            placeholder="One line about how the day went…"
            value={log?.note ?? ''}
            maxLength={200}
            onChange={(event) => setNote(date, todayType, event.target.value, blocks.length)}
          />
        </section>
      )}

      <button
        type="button"
        className={
          blocks.length > 0 ? 'btn btn-soft w-full' : 'btn btn-soft w-full md:mx-auto md:max-w-md'
        }
        onClick={() => startNewBlock(nowMinutes, Math.min(24 * 60, nowMinutes + 30))}
      >
        <PlusIcon width={16} height={16} /> Add a block starting now
      </button>

      </div>

      {editing && (
        <BlockSheet
          block={editing.block}
          isNew={editing.isNew}
          dayType={todayType}
          key={editing.block.id}
          otherBlocks={blocks}
          onClose={() => setEditing(null)}
          onSave={(block) => upsertBlock(todayType, block)}
          onDelete={(id) => removeBlock(todayType, id)}
          onDuplicate={(block) => {
            const length = block.end - block.start
            const start = Math.min(24 * 60 - length, block.end)
            upsertBlock(todayType, { ...block, id: newId(), start, end: start + length })
          }}
        />
      )}
    </div>
  )
}

function BlockRow({
  block,
  status,
  isCurrent,
  hour12,
  isLast,
  onOpen,
  onToggle,
}: {
  block: Block
  status: MarkStatus | undefined
  isCurrent: boolean
  hour12: boolean
  isLast: boolean
  onOpen: () => void
  onToggle: () => void
}) {
  const meta = CATEGORIES[block.category]
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
      className="flex items-stretch gap-3 rounded-2xl px-3 py-2.5 text-left transition active:scale-[0.995]"
      style={{
        background: isCurrent ? 'var(--surface)' : 'transparent',
        boxShadow: isCurrent ? `inset 0 0 0 1px ${meta.color}55` : undefined,
        borderBottom: isLast ? undefined : '1px solid color-mix(in srgb, var(--border) 60%, transparent)',
        cursor: 'pointer',
      }}
    >
      <div
        className={`shrink-0 pt-0.5 text-right whitespace-nowrap ${hour12 ? 'w-[62px]' : 'w-11'}`}
      >
        <div className="text-[12px] font-medium tabular-nums">{formatTime(block.start, hour12)}</div>
        <div className="muted text-[10px] tabular-nums">{formatTime(block.end, hour12)}</div>
      </div>
      <div className="w-1 shrink-0 rounded-full" style={{ background: meta.color, opacity: status ? 0.55 : 1 }} />
      <div className="min-w-0 flex-1">
        <p
          className="truncate text-sm font-medium"
          style={{
            textDecoration: status === 'skipped' ? 'line-through' : undefined,
            color: status === 'skipped' ? 'var(--muted)' : undefined,
          }}
        >
          {block.title}
        </p>
        {block.details && <p className="muted truncate text-xs">{block.details}</p>}
      </div>
      <button
        type="button"
        aria-label={status === 'done' ? 'Mark as skipped' : status === 'skipped' ? 'Clear status' : 'Mark as done'}
        onClick={(event) => {
          event.stopPropagation()
          onToggle()
        }}
        className="grid h-8 w-8 shrink-0 place-items-center self-center rounded-full border transition"
        style={
          status === 'done'
            ? { background: 'var(--good)', borderColor: 'var(--good)', color: '#04140f' }
            : status === 'skipped'
              ? { borderColor: 'var(--warn)', color: 'var(--warn)' }
              : { borderColor: 'var(--border)', color: 'var(--muted)' }
        }
      >
        {status === 'done' ? <CheckIcon width={16} height={16} /> : status === 'skipped' ? <XIcon width={13} height={13} /> : null}
      </button>
    </div>
  )
}
