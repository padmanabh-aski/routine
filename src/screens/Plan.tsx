import { useState } from 'react'
import { findOverlaps, timelineSpan, totalPlanned } from '../lib/schedule'
import { TEMPLATES } from '../lib/templates'
import { newId } from '../lib/id'
import { clamp, dayTypeOf, formatDuration, formatTime } from '../lib/time'
import type { Block, DayType } from '../types'
import { useStore } from '../store/AppStore'
import { BlockSheet } from '../components/BlockSheet'
import { TimelineEditor } from '../components/TimelineEditor'
import { ArrowRightIcon, PlusIcon } from '../components/icons'
import type { Tab } from '../components/TabBar'

export function Plan({ onNavigate }: { onNavigate: (tab: Tab) => void }) {
  const { data, upsertBlock, removeBlock, applyTemplate } = useStore()
  const [dayType, setDayType] = useState<DayType>(() => dayTypeOf(new Date()))
  const [editing, setEditing] = useState<{ block: Block; isNew: boolean } | null>(null)

  const blocks = data.routine[dayType]
  const overlaps = findOverlaps(blocks)
  const total = totalPlanned(blocks)
  const span = timelineSpan(blocks)
  const hour12 = data.settings.hour12

  const createBlock = (start: number, end: number) => {
    setEditing({
      block: { id: newId(), start: clamp(start, 0, 24 * 60 - 30), end: clamp(end, start + 15, 24 * 60), title: '', category: 'focus' },
      isNew: true,
    })
  }

  const addAfterLast = () => {
    const anchor = blocks.length > 0 ? Math.max(...blocks.map((block) => block.end)) : 9 * 60
    const start = Math.min(24 * 60 - 60, anchor)
    createBlock(start, start + 60)
  }

  return (
    <div className="space-y-4 md:mx-auto md:max-w-2xl">
      <header>
        <p className="muted text-[11px] font-semibold tracking-wider uppercase">Plan</p>
        <h1 className="mt-0.5 text-[22px] font-semibold tracking-tight">Your routine</h1>
      </header>

      <div
        className="grid grid-cols-2 gap-1 rounded-2xl p-1"
        style={{ background: 'var(--surface-2)' }}
        role="tablist"
        aria-label="Routine type"
      >
        {(['weekday', 'weekend'] as DayType[]).map((value) => {
          const active = dayType === value
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setDayType(value)
                setEditing(null)
              }}
              className="rounded-xl py-2 text-sm font-medium capitalize transition"
              style={{
                background: active ? 'var(--surface)' : 'transparent',
                color: active ? 'var(--text)' : 'var(--muted)',
                boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : undefined,
              }}
            >
              {value}
              <span className="muted ml-1.5 text-[11px] font-normal">{data.routine[value].length}</span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="pill">{formatDuration(total)} planned</span>
        <span className="pill">
          {formatTime(span.start, hour12)} – {formatTime(Math.min(span.end, 24 * 60), hour12)}
        </span>
        {overlaps.length > 0 && (
          <span
            className="pill"
            style={{ color: 'var(--warn)', borderColor: 'var(--warn)' }}
            title={overlaps.map(([a, b]) => `${a.title} / ${b.title}`).join(', ')}
          >
            {overlaps.length} overlap{overlaps.length > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {blocks.length === 0 ? (
        <section className="space-y-3">
          <div className="card p-6 text-center">
            <h2 className="text-lg font-semibold">Start {dayType === 'weekday' ? 'a weekday' : 'a weekend'} routine</h2>
            <p className="muted mx-auto mt-1 max-w-[30ch] text-sm">
              Pick a starting point, then drag blocks around and make it yours.
            </p>
          </div>
          {TEMPLATES.filter((template) => template.dayType === dayType).map((template) => (
            <button
              key={template.id}
              type="button"
              className="card flex w-full items-center gap-3 p-4 text-left active:scale-[0.99]"
              onClick={() => applyTemplate(dayType, template.id)}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{template.name}</p>
                <p className="muted mt-0.5 text-xs leading-snug">
                  {template.description} · {template.blocks.length} blocks
                </p>
              </div>
              <ArrowRightIcon width={18} height={18} className="muted shrink-0" />
            </button>
          ))}
          <button type="button" className="btn btn-soft w-full" onClick={() => createBlock(9 * 60, 10 * 60)}>
            <PlusIcon width={16} height={16} /> Start from scratch
          </button>
        </section>
      ) : (
        <>
          <section className="card p-3 pt-4">
            <TimelineEditor
              blocks={blocks}
              hour12={hour12}
              onChange={(id, start, end) => {
                const block = blocks.find((entry) => entry.id === id)
                if (block) upsertBlock(dayType, { ...block, start, end })
              }}
              onOpen={(block) => setEditing({ block, isNew: false })}
              onAddAt={(start, end) => createBlock(start, end)}
            />
          </section>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button type="button" className="btn btn-primary" onClick={addAfterLast}>
              <PlusIcon width={16} height={16} /> Add block
            </button>
            <button type="button" className="btn btn-soft" onClick={() => onNavigate('today')}>
              Open today
            </button>
          </div>

          <p className="muted px-1 text-xs leading-relaxed">
            Drag a block to move it; drag its top or bottom edge to resize. Tap to edit. Dashed gaps can be filled.
          </p>
        </>
      )}

      {editing && (
        <BlockSheet
          block={editing.block}
          isNew={editing.isNew}
          dayType={dayType}
          key={editing.block.id}
          otherBlocks={blocks}
          onClose={() => setEditing(null)}
          onSave={(block) => upsertBlock(dayType, block)}
          onDelete={(id) => removeBlock(dayType, id)}
          onDuplicate={(block) => {
            const length = block.end - block.start
            const start = Math.min(24 * 60 - length, block.end)
            upsertBlock(dayType, { ...block, id: newId(), start, end: start + length })
          }}
        />
      )}
    </div>
  )
}
