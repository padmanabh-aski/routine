import { useState } from 'react'
import type { Block } from '../types'
import { CATEGORIES, findGaps, sortBlocks, timelineSpan } from '../lib/schedule'
import { clamp, formatDuration, formatTime, snap } from '../lib/time'

const PX_PER_MIN = 1.5
const GUTTER = 52

interface DragState {
  id: string
  mode: 'move' | 'start' | 'end'
  pointerId: number
  originY: number
  origStart: number
  origEnd: number
  start: number
  end: number
  moved: boolean
}

interface TimelineEditorProps {
  blocks: Block[]
  hour12: boolean
  onChange: (id: string, start: number, end: number) => void
  onOpen: (block: Block) => void
  onAddAt: (start: number, end: number) => void
}

export function TimelineEditor({ blocks, hour12, onChange, onOpen, onAddAt }: TimelineEditorProps) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const span = timelineSpan(blocks)
  const height = (span.end - span.start) * PX_PER_MIN
  const sorted = sortBlocks(blocks)
  const gaps = findGaps(blocks).filter((gap) => gap.end - gap.start >= 20)

  const beginDrag = (event: React.PointerEvent<HTMLElement>, block: Block, mode: DragState['mode']) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({
      id: block.id,
      mode,
      pointerId: event.pointerId,
      originY: event.clientY,
      origStart: block.start,
      origEnd: block.end,
      start: block.start,
      end: block.end,
      moved: false,
    })
  }

  const moveDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!drag || event.pointerId !== drag.pointerId) return
    event.stopPropagation()
    const rawDelta = (event.clientY - drag.originY) / PX_PER_MIN
    const delta = snap(rawDelta, 5)
    const moved = drag.moved || Math.abs(event.clientY - drag.originY) > 4
    let start = drag.origStart
    let end = drag.origEnd

    if (drag.mode === 'move') {
      const length = drag.origEnd - drag.origStart
      start = clamp(drag.origStart + delta, 0, 24 * 60 - length)
      end = start + length
    } else if (drag.mode === 'end') {
      end = clamp(drag.origEnd + delta, drag.origStart + 5, 24 * 60)
    } else {
      start = clamp(drag.origStart + delta, 0, drag.origEnd - 5)
    }

    if (start !== drag.start || end !== drag.end || moved !== drag.moved) {
      setDrag({ ...drag, start, end, moved })
    }
  }

  const endDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!drag || event.pointerId !== drag.pointerId) return
    event.stopPropagation()
    const draft = drag
    setDrag(null)
    if (!draft.moved) {
      const block = blocks.find((entry) => entry.id === draft.id)
      if (block) onOpen(block)
      return
    }
    if (draft.start !== draft.origStart || draft.end !== draft.origEnd) {
      onChange(draft.id, draft.start, draft.end)
    }
  }

  const hours: number[] = []
  for (let hour = Math.floor(span.start / 60); hour <= Math.ceil(span.end / 60); hour += 1) {
    hours.push(hour)
  }

  return (
    <div className="relative select-none" style={{ height: height + 16 }} aria-label="Routine timeline">
      {hours.map((hour) => {
        const top = (hour * 60 - span.start) * PX_PER_MIN
        if (top < -1 || top > height + 1) return null
        return (
          <div key={hour} className="absolute inset-x-0 flex items-start" style={{ top }}>
            <span className="muted w-11 shrink-0 pr-2 text-right text-[10px] tabular-nums">
              {formatTime((hour % 24) * 60)}
            </span>
            <span
              className="flex-1 border-t"
              style={{ borderColor: 'var(--border)', opacity: hour % 3 === 0 ? 0.95 : 0.45 }}
            />
          </div>
        )
      })}

      {gaps.map((gap) => {
        const top = (gap.start - span.start) * PX_PER_MIN
        const gapHeight = Math.max(20, (gap.end - gap.start) * PX_PER_MIN - 2)
        return (
          <button
            key={`gap-${gap.start}`}
            type="button"
            onClick={() => onAddAt(gap.start, Math.min(gap.end, gap.start + 60))}
            className="absolute rounded-xl border border-dashed text-[11px] transition"
            style={{
              top,
              height: gapHeight,
              left: GUTTER,
              right: 4,
              borderColor: 'var(--border)',
              color: 'var(--muted)',
            }}
          >
            + Free · {formatDuration(gap.end - gap.start)}
          </button>
        )
      })}

      {sorted.map((block) => {
        const meta = CATEGORIES[block.category]
        const active = drag?.id === block.id ? drag : null
        const displayStart = active ? active.start : block.start
        const displayEnd = active ? active.end : block.end
        const top = (displayStart - span.start) * PX_PER_MIN
        // Never taller than the slot: a minimum height used to paint a short block (15 min) over the
        // top of the next one, which read as an overlap even though the times were adjacent.
        const blockHeight = Math.max(6, (displayEnd - displayStart) * PX_PER_MIN - 2)
        const dense = blockHeight < 26
        const showRange = blockHeight >= 40
        const indent = Math.min(2, sorted.filter((other) => other.id !== block.id && other.start < block.start && other.end > block.start).length) * 9
        const dragging = active !== null

        return (
          <div
            key={block.id}
            role="button"
            tabIndex={0}
            onPointerDown={(event) => beginDrag(event, block, 'move')}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={() => setDrag(null)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onOpen(block)
              }
            }}
            className={`absolute touch-none overflow-hidden rounded-lg border text-left outline-none ${dense ? 'px-2' : 'px-3 py-1.5'}`}
            style={{
              top,
              height: blockHeight,
              left: GUTTER + indent,
              right: 4,
              zIndex: dragging ? 30 : 10,
              background: meta.soft,
              borderColor: meta.color,
              boxShadow: dragging ? '0 10px 30px rgba(0,0,0,0.25)' : undefined,
              cursor: dragging ? 'grabbing' : 'grab',
            }}
          >
            <div className={`flex items-center gap-2 ${dense ? 'h-full' : ''}`}>
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: meta.color }} />
              <span className={`truncate font-medium ${dense ? 'text-[11px]' : 'text-[13px]'}`}>{block.title}</span>
              <span className={`muted ml-auto shrink-0 tabular-nums ${dense ? 'text-[9px]' : 'text-[10px]'}`}>
                {formatTime(displayStart, hour12)}
              </span>
            </div>
            {showRange && (
              <p className="muted mt-0.5 truncate text-[11px]">
                {formatTime(displayStart, hour12)} – {formatTime(displayEnd, hour12)}
                {block.details ? ` · ${block.details}` : ''}
              </p>
            )}
            <div
              className="absolute inset-x-0 top-0 h-1.5 cursor-ns-resize"
              onPointerDown={(event) => beginDrag(event, block, 'start')}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={() => setDrag(null)}
            />
            <div
              className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize"
              onPointerDown={(event) => beginDrag(event, block, 'end')}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={() => setDrag(null)}
            />
          </div>
        )
      })}
    </div>
  )
}
