import { describe, expect, it } from 'vitest'
import {
  adoptRoutine,
  compareStamps,
  deleteBlock,
  docFromAppData,
  emptyDoc,
  mergeDocs,
  nextStamp,
  project,
  putBlock,
  replaceDayType,
  routineConflicts,
  routineCounts,
  sameDoc,
  setLogNote,
  setMark,
  setOverride,
  setSetting,
} from './model'
import type { AppData, Block } from '../../types'

const DEVICE_A = 'device-a'
const DEVICE_B = 'device-b'

function block(id: string, start: number, end: number, title = id): Block {
  return { id, start, end, title, category: 'focus' }
}

function stamp(t: number, d = DEVICE_A) {
  return { t, d }
}

function emptyApp(): AppData {
  return {
    version: 1,
    routine: { weekday: [], weekend: [] },
    settings: { leadMinutes: 5, theme: 'system', hour12: false },
    logs: {},
    overrides: {},
  }
}

describe('stamps', () => {
  it('orders by time then device', () => {
    expect(compareStamps(stamp(10), stamp(10))).toBe(0)
    expect(compareStamps(stamp(11), stamp(10))).toBe(1)
    expect(compareStamps(stamp(10, 'a'), stamp(10, 'b'))).toBe(-1)
  })

  it('walks forward even inside the same millisecond', () => {
    const first = nextStamp(DEVICE_A, 0, 1000)
    const second = nextStamp(DEVICE_A, first.t, 1000)
    const third = nextStamp(DEVICE_A, second.t, 1000)
    expect([first.t, second.t, third.t]).toEqual([1000, 1001, 1002])
  })
})

describe('merge', () => {
  it('keeps the newer edit of the same block', () => {
    const base = putBlock(emptyDoc(), 'weekday', block('b1', 540, 600, 'Deep work'), stamp(100))
    const edited = putBlock(base, 'weekday', block('b1', 540, 600, 'Deep work v2'), stamp(200, DEVICE_B))
    const merged = mergeDocs(base, edited)
    expect(merged.blocks.b1.title).toBe('Deep work v2')
    expect(project(merged).routine.weekday).toHaveLength(1)
  })

  it('does not resurrect a block deleted on the other device', () => {
    const created = putBlock(emptyDoc(), 'weekday', block('b1', 540, 600), stamp(100))
    const removed = deleteBlock(created, 'b1', stamp(300, DEVICE_B))
    const merged = mergeDocs(created, removed)
    expect(project(merged).routine.weekday).toHaveLength(0)
    expect(merged.blocks.b1.deleted).toBe(true)
  })

  it('keeps a block re-added after a delete', () => {
    const created = putBlock(emptyDoc(), 'weekday', block('b1', 540, 600), stamp(100))
    const removed = deleteBlock(created, 'b1', stamp(300))
    const restored = putBlock(removed, 'weekday', block('b1', 540, 600, 'Back'), stamp(400))
    expect(project(restored).routine.weekday[0].title).toBe('Back')
  })

  it('merges check-ins independently per device', () => {
    let a = setMark(emptyDoc(), '2026-12-13', 'weekend', 'b1', 'done', 3, stamp(100))
    let b = setMark(emptyDoc(), '2026-12-13', 'weekend', 'b2', 'skipped', 3, stamp(150, DEVICE_B))
    const merged = mergeDocs(a, b)
    const log = project(merged).logs['2026-12-13']
    expect(log.marks).toEqual({ b1: 'done', b2: 'skipped' })

    a = setMark(a, '2026-12-13', 'weekend', 'b1', 'skipped', 3, stamp(200))
    b = setMark(b, '2026-12-13', 'weekend', 'b1', 'done', 3, stamp(300, DEVICE_B))
    expect(project(mergeDocs(a, b)).logs['2026-12-13'].marks.b1).toBe('done')
  })

  it('treats clearing a mark as a value that can win', () => {
    const marked = setMark(emptyDoc(), '2026-12-13', 'weekend', 'b1', 'done', 3, stamp(100))
    const cleared = setMark(marked, '2026-12-13', 'weekend', 'b1', null, 3, stamp(200, DEVICE_B))
    expect(project(mergeDocs(marked, cleared)).logs['2026-12-13']).toBeUndefined()
  })

  it('merges notes without dropping the other device’s marks', () => {
    const a = setLogNote(emptyDoc(), '2026-12-13', 'weekend', 'desk note', 2, stamp(100))
    const b = setMark(a, '2026-12-13', 'weekend', 'b1', 'done', 2, stamp(200, DEVICE_B))
    const log = project(mergeDocs(a, b)).logs['2026-12-13']
    expect(log.note).toBe('desk note')
    expect(log.marks.b1).toBe('done')
  })

  it('is commutative and idempotent', () => {
    const a = putBlock(emptyDoc(), 'weekday', block('b1', 540, 600), stamp(100))
    const b = putBlock(a, 'weekday', block('b2', 600, 660), stamp(200, DEVICE_B))
    const c = setSetting(b, 'hour12', true, stamp(300, DEVICE_B))
    expect(sameDoc(mergeDocs(a, c), mergeDocs(c, a))).toBe(true)
    expect(sameDoc(mergeDocs(c, c), c)).toBe(true)
    expect(sameDoc(mergeDocs(mergeDocs(a, b), c), mergeDocs(a, mergeDocs(b, c)))).toBe(true)
  })

  it('keeps the newer settings value per key', () => {
    // Desk is newer on lead time, phone is newer on theme: both should survive independently.
    const desk = setSetting(setSetting(emptyDoc(), 'leadMinutes', 15, stamp(130)), 'theme', 'dark', stamp(120))
    const phone = setSetting(setSetting(emptyDoc(), 'leadMinutes', 5, stamp(90, DEVICE_B)), 'theme', 'light', stamp(100, DEVICE_B))
    const projected = project(mergeDocs(desk, phone)).settings
    expect(projected.leadMinutes).toBe(15)
    expect(projected.theme).toBe('dark')
  })

  it('survives a merge where one side has never seen a log', () => {
    const a = setMark(emptyDoc(), '2026-12-12', 'weekday', 'b1', 'done', 4, stamp(100))
    const merged = mergeDocs(a, emptyDoc())
    expect(project(merged).logs['2026-12-12'].marks.b1).toBe('done')
  })
})

describe('replaceDayType', () => {
  it('tombstones blocks that were removed from the timeline', () => {
    const doc = replaceDayType(
      emptyDoc(),
      'weekday',
      [block('a', 540, 600), block('b', 600, 660)],
      stamp(100),
    )
    const next = replaceDayType(doc, 'weekday', [block('a', 540, 600)], stamp(200))
    expect(project(next).routine.weekday.map((entry) => entry.id)).toEqual(['a'])
    expect(next.blocks.b.deleted).toBe(true)
  })

  it('leaves the other routine alone', () => {
    let doc = replaceDayType(emptyDoc(), 'weekend', [block('w', 600, 660)], stamp(100))
    doc = replaceDayType(doc, 'weekday', [block('d', 540, 600)], stamp(200))
    expect(doc.blocks.w.deleted).toBeFalsy()
    expect(project(doc).routine.weekend).toHaveLength(1)
  })
})

describe('project', () => {
  it('sorts blocks by start time and drops deleted ones', () => {
    let doc = emptyDoc()
    doc = putBlock(doc, 'weekday', block('late', 900, 960), stamp(100))
    doc = putBlock(doc, 'weekday', block('early', 480, 540), stamp(101))
    doc = deleteBlock(doc, 'late', stamp(102))
    expect(project(doc).routine.weekday.map((entry) => entry.id)).toEqual(['early'])
  })

  it('ignores unknown settings values', () => {
    let doc = setSetting(emptyDoc(), 'theme', 'chartreuse', stamp(100))
    doc = setSetting(doc, 'hour12', 'yes', stamp(101))
    expect(project(doc).settings).toEqual({ leadMinutes: 5, theme: 'system', hour12: false })
  })

  it('applies and clears day overrides', () => {
    const doc = setOverride(emptyDoc(), '2026-12-25', 'weekend', stamp(100))
    expect(project(doc).overrides).toEqual({ '2026-12-25': 'weekend' })
    const cleared = setOverride(doc, '2026-12-25', null, stamp(200))
    expect(project(cleared).overrides).toEqual({})
  })
})

describe('docFromAppData', () => {
  it('round-trips an imported backup', () => {
    const app: AppData = {
      ...emptyApp(),
      routine: { weekday: [block('a', 540, 600, 'Deep work')], weekend: [block('w', 600, 660)] },
      logs: { '2026-12-12': { date: '2026-12-12', dayType: 'weekday', marks: { a: 'done' }, planned: 1, note: 'hi' } },
      overrides: { '2026-12-25': 'weekend' },
      settings: { leadMinutes: 10, theme: 'dark', hour12: true },
    }
    const projected = project(docFromAppData(app, DEVICE_A, 100))
    expect(projected.routine).toEqual(app.routine)
    expect(projected.settings).toEqual(app.settings)
    expect(projected.overrides).toEqual(app.overrides)
    expect(projected.logs['2026-12-12']).toEqual(app.logs['2026-12-12'])
  })
})

describe('joining two devices', () => {
  it('reports day types where both sides built their own routine', () => {
    const local = putBlock(emptyDoc(), 'weekday', block('a', 540, 600), stamp(100))
    const room = putBlock(emptyDoc(), 'weekday', block('b', 540, 600), stamp(200, DEVICE_B))
    expect(routineConflicts(local, room)).toEqual([{ dayType: 'weekday', local: 1, room: 1 }])
  })

  it('stays quiet when this routine already came from the room', () => {
    const room = putBlock(emptyDoc(), 'weekday', block('a', 540, 600), stamp(100))
    expect(routineConflicts(mergeDocs(emptyDoc(), room), room)).toEqual([])
  })

  it('does not report a day type only one side has built', () => {
    const local = putBlock(emptyDoc(), 'weekend', block('w', 600, 660), stamp(100))
    const room = putBlock(emptyDoc(), 'weekday', block('b', 540, 600), stamp(200, DEVICE_B))
    expect(routineConflicts(local, room)).toEqual([])
  })

  it('adopts the room routine for shared day types and keeps the rest', () => {
    const local = putBlock(
      putBlock(emptyDoc(), 'weekday', block('a', 540, 600), stamp(100)),
      'weekend',
      block('w', 600, 660),
      stamp(100),
    )
    const room = putBlock(emptyDoc(), 'weekday', block('b', 540, 600), stamp(200, DEVICE_B))
    const joined = adoptRoutine(mergeDocs(local, room), room, stamp(300))
    expect(project(joined).routine.weekday.map((entry) => entry.id)).toEqual(['b'])
    expect(project(joined).routine.weekend.map((entry) => entry.id)).toEqual(['w'])
  })

  it('makes both devices converge on one routine', () => {
    const local = putBlock(emptyDoc(), 'weekday', block('a', 540, 600), stamp(100))
    const room = putBlock(emptyDoc(), 'weekday', block('b', 540, 600), stamp(200, DEVICE_B))
    const joined = adoptRoutine(mergeDocs(local, room), room, stamp(300))
    const otherDevice = mergeDocs(room, joined)
    expect(project(otherDevice).routine.weekday.map((entry) => entry.id)).toEqual(['b'])
    expect(project(joined).routine.weekday.map((entry) => entry.id)).toEqual(['b'])
  })

  it('keeps check-ins when this device adopts the other routine', () => {
    const marked = setMark(
      putBlock(emptyDoc(), 'weekday', block('a', 540, 600), stamp(100)),
      '2026-12-14',
      'weekday',
      'a',
      'done',
      60,
      stamp(110),
    )
    const room = putBlock(emptyDoc(), 'weekday', block('b', 540, 600), stamp(200, DEVICE_B))
    const joined = adoptRoutine(mergeDocs(marked, room), room, stamp(300))
    expect(project(joined).routine.weekday.map((entry) => entry.id)).toEqual(['b'])
    expect(project(joined).logs['2026-12-14']?.marks.a).toBe('done')
  })

  it('counts live blocks per day type', () => {
    const doc = deleteBlock(
      putBlock(
        putBlock(emptyDoc(), 'weekday', block('a', 60, 120), stamp(100)),
        'weekday',
        block('b', 180, 240),
        stamp(100),
      ),
      'a',
      stamp(200),
    )
    expect(routineCounts(doc)).toEqual({ weekday: 1, weekend: 0 })
  })
})
