import { useEffect, useMemo, useState } from 'react'
import type { Block, Category, DayType } from '../types'
import { CATEGORIES, CATEGORY_ORDER, overlapsBlock, validateBlock } from '../lib/schedule'
import { clamp, formatDuration, formatTime, parseTime } from '../lib/time'
import { TrashIcon, XIcon } from './icons'

interface BlockSheetProps {
  block: Block
  isNew: boolean
  dayType: DayType
  otherBlocks: Block[]
  onClose: () => void
  onSave: (block: Block) => void
  onDelete: (id: string) => void
  onDuplicate: (block: Block) => void
}

const QUICK_DURATIONS = [15, 30, 45, 60, 90]

export function BlockSheet({
  block,
  isNew,
  dayType,
  otherBlocks,
  onClose,
  onSave,
  onDelete,
  onDuplicate,
}: BlockSheetProps) {
  const [title, setTitle] = useState(block.title)
  const [details, setDetails] = useState(block.details ?? '')
  const [category, setCategory] = useState<Category>(block.category)
  const [start, setStart] = useState(block.start)
  const [end, setEnd] = useState(block.end)
  const [lead, setLead] = useState<number | null>(block.reminderLeadMin ?? null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const draft = useMemo<Block>(
    () => ({
      ...block,
      title: title.trim(),
      details: details.trim() ? details.trim() : undefined,
      category,
      start,
      end,
      reminderLeadMin: lead ?? undefined,
    }),
    [block, title, details, category, start, end, lead],
  )

  const errors = validateBlock(draft)
  const conflicts = errors.length === 0 ? overlapsBlock(otherBlocks, draft) : []
  const duration = Math.max(0, end - start)

  const setStartSafely = (minutes: number) => {
    setStart(minutes)
    if (end <= minutes + 5) setEnd(Math.min(24 * 60, minutes + 30))
  }

  const setDuration = (minutes: number) => {
    setEnd(clamp(start + minutes, start + 5, 24 * 60))
  }

  return (
    <div
      className="animate-fade fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] md:items-center md:p-6"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="animate-sheet bg-[var(--surface)] flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-3xl border-t md:max-w-lg md:rounded-3xl md:border"
        style={{
          borderColor: 'var(--border)',
          paddingBottom: 'calc(env(safe-area-inset-bottom) + 20px)',
        }}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'New block' : 'Edit block'}
      >
        <div className="bg-[var(--border)] mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full" />

        <div className="flex items-center justify-between px-5 pt-3 pb-1">
          <div>
            <h2 className="text-lg font-semibold">{isNew ? 'New block' : 'Edit block'}</h2>
            <p className="muted text-xs">
              {dayType === 'weekday' ? 'Weekday routine' : 'Weekend routine'} · {formatDuration(duration)}
            </p>
          </div>
          <button className="btn btn-soft h-9 w-9 rounded-full p-0" onClick={onClose} aria-label="Close">
            <XIcon width={18} height={18} />
          </button>
        </div>

        <div className="space-y-4 px-5 pt-3">
          <div>
            <label className="label" htmlFor="block-title">
              Title
            </label>
            <input
              id="block-title"
              className="field"
              value={title}
              maxLength={60}
              placeholder="Deep focus"
              autoFocus={isNew}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div>
            <span className="label">Category</span>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_ORDER.map((value) => {
                const meta = CATEGORIES[value]
                const selected = category === value
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setCategory(value)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition"
                    style={{
                      borderColor: selected ? meta.color : 'var(--border)',
                      background: selected ? meta.soft : 'transparent',
                      color: selected ? meta.color : 'var(--muted)',
                    }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} />
                    {meta.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="block-start">
                Starts
              </label>
              <input
                id="block-start"
                type="time"
                step={300}
                className="field tabular-nums"
                value={formatTime(start)}
                onChange={(event) => {
                  const parsed = parseTime(event.target.value)
                  if (parsed !== null) setStartSafely(parsed)
                }}
              />
            </div>
            <div>
              <label className="label" htmlFor="block-end">
                Ends
              </label>
              <input
                id="block-end"
                type="time"
                step={300}
                className="field tabular-nums"
                value={formatTime(end)}
                onChange={(event) => {
                  const parsed = parseTime(event.target.value)
                  if (parsed !== null) setEnd(parsed)
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_DURATIONS.map((minutes) => {
              const active = duration === minutes
              return (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => setDuration(minutes)}
                  className="rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    color: active ? 'var(--accent)' : 'var(--muted)',
                    background: active ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  {formatDuration(minutes)}
                </button>
              )
            })}
          </div>

          <div>
            <label className="label" htmlFor="block-details">
              Details
            </label>
            <textarea
              id="block-details"
              className="field min-h-20 resize-none"
              value={details}
              maxLength={280}
              placeholder="What does done look like?"
              onChange={(event) => setDetails(event.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="block-lead">
              Reminder
            </label>
            <select
              id="block-lead"
              className="field"
              value={lead === null ? 'default' : String(lead)}
              onChange={(event) => {
                const value = event.target.value
                setLead(value === 'default' ? null : Number(value))
              }}
            >
              <option value="default">Use the default lead time</option>
              <option value="0">No reminder for this block</option>
              <option value="5">5 minutes before</option>
              <option value="10">10 minutes before</option>
              <option value="15">15 minutes before</option>
              <option value="30">30 minutes before</option>
            </select>
          </div>

          {errors.length > 0 && (
            <div className="rounded-xl border px-3 py-2 text-xs" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
              {errors[0]}
            </div>
          )}

          {errors.length === 0 && conflicts.length > 0 && (
            <div
              className="rounded-xl border px-3 py-2 text-xs"
              style={{ borderColor: 'var(--warn)', color: 'var(--warn)' }}
            >
              Overlaps with {conflicts.map((entry) => `“${entry.title}”`).join(', ')}. That is allowed, but it will be
              flagged in the plan.
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={errors.length > 0}
              onClick={() => {
                onSave(draft)
                onClose()
              }}
            >
              {isNew ? 'Add block' : 'Save changes'}
            </button>
            {!isNew && (
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => {
                  onDuplicate(draft)
                  onClose()
                }}
                aria-label="Duplicate block"
              >
                Duplicate
              </button>
            )}
          </div>

          {!isNew && (
            <div className="pb-1">
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-danger flex-1"
                    onClick={() => {
                      onDelete(block.id)
                      onClose()
                    }}
                  >
                    <TrashIcon width={16} height={16} /> Delete for good
                  </button>
                  <button type="button" className="btn btn-soft" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger w-full"
                  onClick={() => setConfirmDelete(true)}
                >
                  <TrashIcon width={16} height={16} /> Delete block
                </button>
              )}
            </div>
          )}

          <p className="muted pb-2 text-center text-[11px]">
            Times follow your device clock and locale.
          </p>
        </div>
      </div>
    </div>
  )
}
