import { describe, expect, it } from 'vitest'
import {
  blockAt,
  findGaps,
  findOverlaps,
  overlapsBlock,
  scheduleState,
  sortBlocks,
  timelineSpan,
  totalPlanned,
  validateBlock,
} from './schedule'
import type { Block } from '../types'

const block = (id: string, start: number, end: number, extra: Partial<Block> = {}): Block => ({
  id,
  start,
  end,
  title: id,
  category: 'focus',
  ...extra,
})

const day = [block('focus', 540, 720), block('lunch', 720, 765), block('admin', 780, 840)]

describe('scheduleState', () => {
  it('before the first block: nothing current, first block next', () => {
    const state = scheduleState(day, 500)
    expect(state.current).toBeNull()
    expect(state.next?.id).toBe('focus')
    expect(state.untilNext).toBe(40)
    expect(state.remaining).toBeNull()
  })

  it('inside a block: current set with remaining and progress', () => {
    const state = scheduleState(day, 630)
    expect(state.current?.id).toBe('focus')
    expect(state.remaining).toBe(90)
    expect(state.progress).toBeCloseTo(0.5)
    expect(state.next?.id).toBe('lunch')
    expect(state.untilNext).toBe(90)
  })

  it('exactly at a block start counts as current', () => {
    const state = scheduleState(day, 540)
    expect(state.current?.id).toBe('focus')
    expect(state.progress).toBe(0)
  })

  it('exactly at a block end hands over to the adjacent block', () => {
    const state = scheduleState(day, 720)
    expect(state.current?.id).toBe('lunch')
    expect(state.progress).toBe(0)
  })

  it('in a gap between blocks', () => {
    const state = scheduleState(day, 770)
    expect(state.current).toBeNull()
    expect(state.next?.id).toBe('admin')
    expect(state.untilNext).toBe(10)
  })

  it('after the last block the day is done', () => {
    const state = scheduleState(day, 900)
    expect(state.current).toBeNull()
    expect(state.next).toBeNull()
    expect(state.untilNext).toBeNull()
  })

  it('resolves overlaps to the block that started last', () => {
    const overlapping = [block('long', 540, 720), block('late', 600, 660)]
    const state = scheduleState(overlapping, 620)
    expect(state.current?.id).toBe('late')
    expect(state.progress).toBeCloseTo(20 / 60)
    expect(state.next).toBeNull()
  })

  it('handles an empty day', () => {
    const state = scheduleState([], 600)
    expect(state.current).toBeNull()
    expect(state.next).toBeNull()
    expect(state.firstStart).toBeNull()
    expect(state.lastEnd).toBeNull()
  })

  it('reports the day span', () => {
    const state = scheduleState(day, 600)
    expect(state.firstStart).toBe(540)
    expect(state.lastEnd).toBe(840)
  })
})

describe('gaps and overlaps', () => {
  it('finds the windows between blocks', () => {
    expect(findGaps(day)).toEqual([
      { start: 765, end: 780 },
    ])
    expect(findGaps([block('a', 540, 600), block('b', 660, 720)])).toEqual([{ start: 600, end: 660 }])
    expect(findGaps([block('a', 540, 600)])).toEqual([])
    expect(findGaps([])).toEqual([])
  })

  it('ignores nested blocks when finding gaps', () => {
    expect(findGaps([block('a', 540, 720), block('b', 600, 660)])).toEqual([])
  })

  it('detects overlapping pairs', () => {
    expect(findOverlaps(day)).toEqual([])
    const overlaps = findOverlaps([block('a', 540, 660), block('b', 600, 720), block('c', 720, 780)])
    expect(overlaps).toHaveLength(1)
    expect(overlaps[0].map((entry) => entry.id)).toEqual(['a', 'b'])
  })

  it('filters overlaps for a candidate block', () => {
    const candidate = block('new', 700, 760)
    expect(overlapsBlock(day, candidate).map((entry) => entry.id)).toEqual(['focus', 'lunch'])
    expect(overlapsBlock(day, block('new', 900, 960))).toEqual([])
    expect(overlapsBlock(day, block('lunch', 720, 780))).toEqual([])
  })
})

describe('sorting and totals', () => {
  it('sorts by start then end without mutating', () => {
    const input = [block('b', 720, 780), block('a', 540, 600)]
    expect(sortBlocks(input).map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(input[0].id).toBe('b')
  })

  it('sums planned minutes', () => {
    expect(totalPlanned(day)).toBe(285)
    expect(totalPlanned([])).toBe(0)
  })

  it('looks blocks up by id', () => {
    expect(blockAt(day, 'lunch')?.start).toBe(720)
    expect(blockAt(day, 'missing')).toBeUndefined()
  })
})

describe('validateBlock', () => {
  it('accepts a normal block', () => {
    expect(validateBlock(block('fine', 540, 600))).toEqual([])
  })

  it('rejects bad ranges and empty titles', () => {
    expect(validateBlock(block('x', 600, 600))).toContain('The end time must be after the start time.')
    expect(validateBlock(block('x', 600, 540))).toContain('The end time must be after the start time.')
    expect(validateBlock(block('x', 600, 1441))).toContain('Blocks cannot run past midnight.')
    expect(validateBlock(block('x', -5, 60))).toContain('Start time must be within the day.')
    expect(validateBlock(block('x', 540, 600, { title: '  ' }))).toContain('Give the block a name.')
  })
})

describe('timelineSpan', () => {
  it('pads to whole hours', () => {
    expect(timelineSpan([block('a', 545, 725)])).toEqual({ start: 510, end: 810 })
  })

  it('clamps to the day and falls back to a default window', () => {
    expect(timelineSpan([block('a', 0, 1440)])).toEqual({ start: 0, end: 1440 })
    expect(timelineSpan([])).toEqual({ start: 480, end: 1200 })
  })
})
