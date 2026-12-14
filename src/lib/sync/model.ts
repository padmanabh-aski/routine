import type { AppData, Block, Category, DayLog, DayType, MarkStatus, Routine, Settings } from '../../types'
import { sortBlocks } from '../schedule'

/**
 * Sync model.
 *
 * Every mutable record carries a stamp: `{ t: epoch ms, d: deviceId }`. Merging two documents is a
 * per-record last-write-wins pick, ordered by `t` and broken by `d` so both devices always agree on
 * the winner. Deletions are kept as tombstones so a delete on one device isn't resurrected by an
 * older copy on the other.
 *
 * The UI never sees this shape: `project()` turns a document into the plain `AppData` the screens
 * already use.
 */

export const DEFAULT_SETTINGS: Settings = {
  leadMinutes: 5,
  theme: 'system',
  hour12: false,
}

export interface Stamp {
  t: number
  d: string
}

export interface DocBlock {
  id: string
  dayType: DayType
  start: number
  end: number
  title: string
  details?: string
  category: Category
  reminderLeadMin?: number
  deleted?: boolean
  s: Stamp
}

export interface DocLog {
  date: string
  dayType: DayType
  planned: number
  note?: string
  marks: Record<string, { status: MarkStatus | null; s: Stamp }>
  day: Stamp
  noteS?: Stamp
}

export interface DocValue<T> {
  value: T
  s: Stamp
}

export interface SyncDoc {
  v: 2
  blocks: Record<string, DocBlock>
  logs: Record<string, DocLog>
  settings: Record<string, DocValue<unknown>>
  overrides: Record<string, DocValue<DayType | null>>
}

export function emptyDoc(): SyncDoc {
  return { v: 2, blocks: {}, logs: {}, settings: {}, overrides: {} }
}

/** Total order on stamps, used by every merge decision. */
export function compareStamps(a: Stamp, b: Stamp): number {
  if (a.t !== b.t) return a.t < b.t ? -1 : 1
  if (a.d === b.d) return 0
  return a.d < b.d ? -1 : 1
}

export function newer<T extends { s: Stamp }>(a: T, b: T): T {
  return compareStamps(a.s, b.s) >= 0 ? a : b
}

/**
 * Stamps must strictly increase per device, otherwise two edits in the same millisecond would tie
 * and one of them would be silently dropped.
 */
export function nextStamp(deviceId: string, previous: number, now = Date.now()): Stamp {
  return { t: Math.max(now, previous + 1), d: deviceId }
}

function stampFrom(deviceId: string, t: number): Stamp {
  return { t, d: deviceId }
}

/** Builds a document from legacy/imported data, stamping everything with one clock value. */
export function docFromAppData(data: AppData, deviceId: string, t = Date.now()): SyncDoc {
  const s = stampFrom(deviceId, t)
  const doc = emptyDoc()
  for (const dayType of ['weekday', 'weekend'] as const) {
    for (const block of data.routine[dayType]) {
      doc.blocks[block.id] = { ...block, dayType, s }
    }
  }
  for (const log of Object.values(data.logs)) {
    const marks: DocLog['marks'] = {}
    for (const [blockId, status] of Object.entries(log.marks)) marks[blockId] = { status, s }
    doc.logs[log.date] = {
      date: log.date,
      dayType: log.dayType,
      planned: log.planned,
      note: log.note,
      marks,
      day: s,
      noteS: log.note ? s : undefined,
    }
  }
  for (const [key, value] of Object.entries(data.settings)) {
    doc.settings[key] = { value, s }
  }
  for (const [date, dayType] of Object.entries(data.overrides)) {
    doc.overrides[date] = { value: dayType, s }
  }
  return doc
}

function mergeLog(a: DocLog, b: DocLog): DocLog {
  const marks: DocLog['marks'] = { ...a.marks }
  for (const [blockId, mark] of Object.entries(b.marks)) {
    const existing = marks[blockId]
    marks[blockId] = existing ? newer(existing, mark) : mark
  }
  const noteWinner = newer(
    { value: a.note, s: a.noteS ?? a.day },
    { value: b.note, s: b.noteS ?? b.day },
  )
  const dayWinner = newer({ value: a, s: a.day }, { value: b, s: b.day }).value
  return {
    date: a.date,
    dayType: dayWinner.dayType,
    planned: dayWinner.planned,
    note: noteWinner.value,
    marks,
    day: dayWinner.day,
    noteS: noteWinner.s,
  }
}

/** Commutative, associative, idempotent: merging twice is the same as merging once. */
export function mergeDocs(a: SyncDoc, b: SyncDoc): SyncDoc {
  const out = emptyDoc()

  for (const id of new Set([...Object.keys(a.blocks), ...Object.keys(b.blocks)])) {
    const left = a.blocks[id]
    const right = b.blocks[id]
    if (!left) out.blocks[id] = right
    else if (!right) out.blocks[id] = left
    else out.blocks[id] = newer(left, right)
  }

  for (const date of new Set([...Object.keys(a.logs), ...Object.keys(b.logs)])) {
    const left = a.logs[date]
    const right = b.logs[date]
    if (!left) out.logs[date] = right
    else if (!right) out.logs[date] = left
    else out.logs[date] = mergeLog(left, right)
  }

  for (const key of new Set([...Object.keys(a.settings), ...Object.keys(b.settings)])) {
    const left = a.settings[key]
    const right = b.settings[key]
    if (!left) out.settings[key] = right
    else if (!right) out.settings[key] = left
    else out.settings[key] = newer(left, right)
  }

  for (const date of new Set([...Object.keys(a.overrides), ...Object.keys(b.overrides)])) {
    const left = a.overrides[date]
    const right = b.overrides[date]
    if (!left) out.overrides[date] = right
    else if (!right) out.overrides[date] = left
    else out.overrides[date] = newer(left, right)
  }

  return out
}

/** How many live blocks each day type has. */
export function routineCounts(doc: SyncDoc): Record<DayType, number> {
  const counts: Record<DayType, number> = { weekday: 0, weekend: 0 }
  for (const block of Object.values(doc.blocks)) {
    if (!block.deleted) counts[block.dayType] += 1
  }
  return counts
}

export interface RoutineConflict {
  dayType: DayType
  /** Live blocks this device has for the day type. */
  local: number
  /** Live blocks the room has for the day type. */
  room: number
}

/**
 * Day types where this device and the room each have a routine of their own.
 *
 * Two devices that built a routine independently share no block ids, so a plain merge would
 * show both routines at once — every block twice. Joining has to choose for these day types.
 */
export function routineConflicts(local: SyncDoc, room: SyncDoc): RoutineConflict[] {
  const roomIds = new Set<string>()
  const roomCounts: Record<DayType, number> = { weekday: 0, weekend: 0 }
  for (const block of Object.values(room.blocks)) {
    if (block.deleted) continue
    roomIds.add(block.id)
    roomCounts[block.dayType] += 1
  }

  const localCounts: Record<DayType, number> = { weekday: 0, weekend: 0 }
  const localOnly: Record<DayType, number> = { weekday: 0, weekend: 0 }
  for (const block of Object.values(local.blocks)) {
    if (block.deleted) continue
    localCounts[block.dayType] += 1
    if (!roomIds.has(block.id)) localOnly[block.dayType] += 1
  }

  const conflicts: RoutineConflict[] = []
  for (const dayType of ['weekday', 'weekend'] as const) {
    if (roomCounts[dayType] > 0 && localOnly[dayType] > 0) {
      conflicts.push({ dayType, local: localCounts[dayType], room: roomCounts[dayType] })
    }
  }
  return conflicts
}

/**
 * Make the room's routine the one both devices show: for every day type the room defines, this
 * device's own blocks are tombstoned, so the merge converges instead of doubling up. Day types
 * the room has not built are left alone, and check-ins are logs rather than blocks, so they stay.
 */
export function adoptRoutine(local: SyncDoc, room: SyncDoc, s: Stamp): SyncDoc {
  const roomDays = new Set<DayType>()
  for (const block of Object.values(room.blocks)) {
    if (!block.deleted) roomDays.add(block.dayType)
  }

  let changed = false
  const blocks = { ...local.blocks }
  for (const [id, block] of Object.entries(blocks)) {
    if (block.deleted || !roomDays.has(block.dayType) || room.blocks[id]) continue
    blocks[id] = { ...block, deleted: true, s }
    changed = true
  }
  return changed ? { ...local, blocks } : local
}

function toBlock(block: DocBlock): Block {
  return {
    id: block.id,
    start: block.start,
    end: block.end,
    title: block.title,
    details: block.details,
    category: block.category,
    reminderLeadMin: block.reminderLeadMin,
  }
}

const THEMES = ['system', 'light', 'dark'] as const

function toSettings(doc: SyncDoc): Settings {
  const settings: Settings = { ...DEFAULT_SETTINGS }
  const lead = doc.settings.leadMinutes?.value
  if (typeof lead === 'number' && Number.isFinite(lead) && lead >= 0) settings.leadMinutes = lead
  const theme = doc.settings.theme?.value
  if (typeof theme === 'string' && (THEMES as readonly string[]).includes(theme)) {
    settings.theme = theme as Settings['theme']
  }
  const hour12 = doc.settings.hour12?.value
  if (typeof hour12 === 'boolean') settings.hour12 = hour12
  return settings
}

/** Document -> the shape the screens render. */
export function project(doc: SyncDoc): AppData {
  const routine: Routine = { weekday: [], weekend: [] }
  for (const block of Object.values(doc.blocks)) {
    if (block.deleted) continue
    routine[block.dayType].push(toBlock(block))
  }
  routine.weekday = sortBlocks(routine.weekday)
  routine.weekend = sortBlocks(routine.weekend)

  const logs: Record<string, DayLog> = {}
  for (const log of Object.values(doc.logs)) {
    const marks: Record<string, MarkStatus> = {}
    for (const [blockId, mark] of Object.entries(log.marks)) {
      if (mark.status) marks[blockId] = mark.status
    }
    // A log only exists to record actions. `planned` on its own (a block marked then cleared)
    // would otherwise show up in stats as a day you ignored.
    const empty = Object.keys(marks).length === 0 && !log.note
    if (empty) continue
    logs[log.date] = {
      date: log.date,
      dayType: log.dayType,
      marks,
      planned: log.planned,
      note: log.note,
    }
  }

  const overrides: Record<string, DayType> = {}
  for (const [date, entry] of Object.entries(doc.overrides)) {
    if (entry.value) overrides[date] = entry.value
  }

  return { version: 1, routine, settings: toSettings(doc), logs, overrides }
}

/* ---------- mutations: pure document updates ---------- */

export function putBlock(doc: SyncDoc, dayType: DayType, block: Block, s: Stamp): SyncDoc {
  return {
    ...doc,
    blocks: { ...doc.blocks, [block.id]: { ...block, dayType, deleted: false, s } },
  }
}

export function deleteBlock(doc: SyncDoc, id: string, s: Stamp): SyncDoc {
  const existing = doc.blocks[id]
  if (!existing) return doc
  return {
    ...doc,
    blocks: { ...doc.blocks, [id]: { ...existing, deleted: true, s } },
  }
}

/** Replaces one routine wholesale: blocks that disappear become tombstones. */
export function replaceDayType(doc: SyncDoc, dayType: DayType, blocks: Block[], s: Stamp): SyncDoc {
  const next: Record<string, DocBlock> = { ...doc.blocks }
  const keep = new Set(blocks.map((block) => block.id))
  for (const [id, block] of Object.entries(next)) {
    if (block.dayType === dayType && !block.deleted && !keep.has(id)) {
      next[id] = { ...block, deleted: true, s }
    }
  }
  for (const block of blocks) next[block.id] = { ...block, dayType, deleted: false, s }
  return { ...doc, blocks: next }
}

function ensureLog(doc: SyncDoc, date: string, dayType: DayType, planned: number, s: Stamp): DocLog {
  return (
    doc.logs[date] ?? {
      date,
      dayType,
      planned,
      marks: {},
      day: s,
    }
  )
}

export function setMark(
  doc: SyncDoc,
  date: string,
  dayType: DayType,
  blockId: string,
  status: MarkStatus | null,
  planned: number,
  s: Stamp,
): SyncDoc {
  const log = ensureLog(doc, date, dayType, planned, s)
  return {
    ...doc,
    logs: {
      ...doc.logs,
      [date]: {
        ...log,
        planned: Math.max(log.planned, planned),
        marks: { ...log.marks, [blockId]: { status, s } },
      },
    },
  }
}

export function setLogNote(
  doc: SyncDoc,
  date: string,
  dayType: DayType,
  note: string,
  planned: number,
  s: Stamp,
): SyncDoc {
  const log = ensureLog(doc, date, dayType, planned, s)
  return {
    ...doc,
    logs: {
      ...doc.logs,
      [date]: {
        ...log,
        planned: Math.max(log.planned, planned),
        note: note.trim() ? note : undefined,
        noteS: s,
      },
    },
  }
}

export function setSetting(doc: SyncDoc, key: string, value: unknown, s: Stamp): SyncDoc {
  return { ...doc, settings: { ...doc.settings, [key]: { value, s } } }
}

export function setOverride(doc: SyncDoc, date: string, value: DayType | null, s: Stamp): SyncDoc {
  return { ...doc, overrides: { ...doc.overrides, [date]: { value, s } } }
}

/** True when two documents carry the same content, ignoring object identity. */
export function sameDoc(a: SyncDoc, b: SyncDoc): boolean {
  return JSON.stringify(normalizeDoc(a)) === JSON.stringify(normalizeDoc(b))
}

function normalizeDoc(doc: SyncDoc): SyncDoc {
  const sortRecord = <T>(input: Record<string, T>): Record<string, T> => {
    const out: Record<string, T> = {}
    for (const key of Object.keys(input).sort()) out[key] = input[key]
    return out
  }
  const logs: Record<string, DocLog> = {}
  for (const [date, log] of Object.entries(sortRecord(doc.logs))) {
    logs[date] = { ...log, marks: sortRecord(log.marks) }
  }
  return {
    v: 2,
    blocks: sortRecord(doc.blocks),
    logs,
    settings: sortRecord(doc.settings),
    overrides: sortRecord(doc.overrides),
  }
}
