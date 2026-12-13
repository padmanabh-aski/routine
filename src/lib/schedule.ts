import type { Block, Category } from '../types'

export const CATEGORIES: Record<Category, { label: string; color: string; soft: string }> = {
  focus: { label: 'Focus', color: '#818cf8', soft: 'rgba(129, 140, 248, 0.14)' },
  admin: { label: 'Admin', color: '#fbbf24', soft: 'rgba(251, 191, 36, 0.14)' },
  health: { label: 'Health', color: '#34d399', soft: 'rgba(52, 211, 153, 0.14)' },
  meal: { label: 'Meal', color: '#fb923c', soft: 'rgba(251, 146, 60, 0.14)' },
  personal: { label: 'Personal', color: '#38bdf8', soft: 'rgba(56, 189, 248, 0.14)' },
}

export const CATEGORY_ORDER: Category[] = ['focus', 'admin', 'health', 'meal', 'personal']

export function sortBlocks(blocks: Block[]): Block[] {
  return [...blocks].sort((a, b) => a.start - b.start || a.end - b.end)
}

export interface ScheduleState {
  current: Block | null
  next: Block | null
  /** Minutes until the current block ends */
  remaining: number | null
  /** 0..1 through the current block */
  progress: number
  /** Minutes until the next block starts */
  untilNext: number | null
  firstStart: number | null
  lastEnd: number | null
}

/**
 * Works out what the user should be doing at `now` (minutes from midnight).
 * Overlapping blocks resolve to the most recently started one.
 */
export function scheduleState(blocks: Block[], now: number): ScheduleState {
  const sorted = sortBlocks(blocks)
  const active = sorted.filter((block) => block.start <= now && now < block.end)
  const current = active.length > 0 ? active[active.length - 1] : null
  const next = sorted.find((block) => block.start > now) ?? null

  const remaining = current ? current.end - now : null
  const progress = current ? (now - current.start) / (current.end - current.start) : 0

  return {
    current,
    next,
    remaining,
    progress: Math.min(1, Math.max(0, progress)),
    untilNext: next ? next.start - now : null,
    firstStart: sorted.length > 0 ? sorted[0].start : null,
    lastEnd: sorted.length > 0 ? Math.max(...sorted.map((block) => block.end)) : null,
  }
}

export interface Gap {
  start: number
  end: number
}

/** Free windows between blocks, ignoring overlaps. */
export function findGaps(blocks: Block[]): Gap[] {
  const sorted = sortBlocks(blocks)
  const gaps: Gap[] = []
  let cursor = sorted.length > 0 ? sorted[0].end : 0
  for (const block of sorted.slice(1)) {
    if (block.start > cursor) gaps.push({ start: cursor, end: block.start })
    cursor = Math.max(cursor, block.end)
  }
  return gaps
}

/** Pairs of blocks that overlap in time. */
export function findOverlaps(blocks: Block[]): Array<[Block, Block]> {
  const sorted = sortBlocks(blocks)
  const result: Array<[Block, Block]> = []
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      if (sorted[j].start < sorted[i].end) result.push([sorted[i], sorted[j]])
    }
  }
  return result
}

export function totalPlanned(blocks: Block[]): number {
  return blocks.reduce((sum, block) => sum + Math.max(0, block.end - block.start), 0)
}

export function overlapsBlock(blocks: Block[], candidate: Block): Block[] {
  return blocks.filter(
    (block) => block.id !== candidate.id && block.start < candidate.end && candidate.start < block.end,
  )
}

/** Returns human readable problems with a block, empty when valid. */
export function validateBlock(block: Block): string[] {
  const errors: string[] = []
  if (!block.title.trim()) errors.push('Give the block a name.')
  if (block.start < 0 || block.start >= 24 * 60) errors.push('Start time must be within the day.')
  if (block.end <= block.start) errors.push('The end time must be after the start time.')
  if (block.end > 24 * 60) errors.push('Blocks cannot run past midnight.')
  return errors
}

export function blockAt(blocks: Block[], id: string): Block | undefined {
  return blocks.find((block) => block.id === id)
}

/** Span shown by the plan timeline, padded to whole hours. */
export function timelineSpan(blocks: Block[]): { start: number; end: number } {
  if (blocks.length === 0) return { start: 8 * 60, end: 20 * 60 }
  const first = Math.min(...blocks.map((block) => block.start))
  const last = Math.max(...blocks.map((block) => block.end))
  return {
    start: Math.max(0, Math.floor(first / 60) * 60 - 30),
    end: Math.min(24 * 60, Math.ceil(last / 60) * 60 + 30),
  }
}
