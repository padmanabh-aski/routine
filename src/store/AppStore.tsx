import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { templateById } from '../lib/templates'
import { newId } from '../lib/id'
import type { AppData, Block, DayLog, DayType, MarkStatus, Routine, Settings } from '../types'
import { dbPromise } from './db'
import {
  DEFAULT_SETTINGS,
  adoptRoutine,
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
  setOverride as setDocOverride,
  setSetting,
  type SyncDoc,
} from '../lib/sync/model'
import {
  decryptDoc,
  deriveRoom,
  encryptDoc,
  formatSyncCode,
  newSyncCode,
  normalizeSyncCode,
} from '../lib/sync/crypto'
import { pullDoc, pushDoc, SyncError } from '../lib/sync/client'

const EMPTY_ROUTINE: Routine = { weekday: [], weekend: [] }

const DEVICE_KEY = 'routine:device-id'
const SYNC_CODE_KEY = 'routine:sync-code'
const SYNC_SERVER_KEY = 'routine:sync-server'
const SYNC_LAST_KEY = 'routine:sync-last'
const DEFAULT_SERVER_URL = (import.meta.env.VITE_SYNC_URL as string | undefined)?.trim() ?? ''
const SYNC_INTERVAL_MS = 30_000
const PUSH_DEBOUNCE_MS = 2_500
const FIRST_SYNC_DELAY_MS = 600

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error'

export type JoinStrategy = 'ask' | 'adopt-remote' | 'merge-both'

export interface JoinResult {
  ok: boolean
  error?: string
  /**
   * Set when this device already has a routine of its own for a day type the room also has.
   * Nothing was written: the caller asks which routine should win and calls joinSync again.
   */
  needsChoice?: { local: Record<DayType, number>; room: Record<DayType, number> }
}

export interface SyncInfo {
  status: SyncStatus
  /** Formatted pairing code, e.g. K7QM-3RTA-9WXD-2FHB */
  code: string | null
  room: string | null
  serverUrl: string
  lastSyncAt: number | null
  error: string | null
}

interface StoreValue {
  ready: boolean
  data: AppData
  setBlocks: (dayType: DayType, blocks: Block[]) => void
  upsertBlock: (dayType: DayType, block: Block) => void
  removeBlock: (dayType: DayType, id: string) => void
  applyTemplate: (dayType: DayType, templateId: string) => void
  markBlock: (date: string, dayType: DayType, blockId: string, status: MarkStatus | null, planned: number) => void
  setNote: (date: string, dayType: DayType, note: string, planned: number) => void
  setOverride: (date: string, dayType: DayType | null) => void
  setSettings: (patch: Partial<Settings>) => void
  exportData: () => string
  importData: (json: string) => { ok: boolean; error?: string }
  resetAll: () => void
  sync: SyncInfo
  createSyncCode: () => Promise<void>
  joinSync: (code: string, strategy?: JoinStrategy) => Promise<JoinResult>
  setServerUrl: (url: string) => void
  syncNow: () => Promise<void>
  stopSync: () => void
}

const StoreContext = createContext<StoreValue | null>(null)

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* private mode, ignore */
  }
}

function deviceId(): string {
  const existing = readLocal(DEVICE_KEY)
  if (existing) return existing
  const id = newId()
  writeLocal(DEVICE_KEY, id)
  return id
}

function isBlock(value: unknown): value is Block {
  if (typeof value !== 'object' || value === null) return false
  const block = value as Partial<Block>
  const categories = ['focus', 'admin', 'health', 'meal', 'personal']
  return (
    typeof block.id === 'string' &&
    typeof block.title === 'string' &&
    typeof block.start === 'number' &&
    typeof block.end === 'number' &&
    typeof block.category === 'string' &&
    categories.includes(block.category)
  )
}

/** Accepts only a recognizable backup file (version 1 plain data or version 2 sync document). */
function parseBackup(json: string): SyncDoc | null {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Partial<AppData> & { doc?: SyncDoc }

  if (candidate.doc) {
    const doc = candidate.doc
    if (doc.v !== 2 || typeof doc.blocks !== 'object' || typeof doc.logs !== 'object') return null
    return doc
  }

  if (!candidate.routine || typeof candidate.routine !== 'object') return null
  const weekday = Array.isArray(candidate.routine.weekday) ? candidate.routine.weekday.filter(isBlock) : null
  const weekend = Array.isArray(candidate.routine.weekend) ? candidate.routine.weekend.filter(isBlock) : null
  if (!weekday || !weekend) return null

  const settings: Settings = { ...DEFAULT_SETTINGS, ...(candidate.settings ?? {}) }
  const data: AppData = {
    version: 1,
    routine: { weekday, weekend },
    settings,
    logs: candidate.logs && typeof candidate.logs === 'object' ? (candidate.logs as Record<string, DayLog>) : {},
    overrides:
      candidate.overrides && typeof candidate.overrides === 'object'
        ? (candidate.overrides as Record<string, DayType>)
        : {},
  }
  return docFromAppData(data, deviceId(), Date.now())
}

function highestStamp(doc: SyncDoc): number {
  let max = 0
  const consider = (stamp?: { t: number }) => {
    if (stamp && stamp.t > max) max = stamp.t
  }
  for (const block of Object.values(doc.blocks)) consider(block.s)
  for (const log of Object.values(doc.logs)) {
    consider(log.day)
    for (const mark of Object.values(log.marks)) consider(mark.s)
  }
  for (const entry of Object.values(doc.settings)) consider(entry.s)
  for (const entry of Object.values(doc.overrides)) consider(entry.s)
  return max
}

function messageOf(error: unknown): string {
  if (error instanceof SyncError) return error.message
  if (error instanceof Error) return error.message
  return 'Sync failed.'
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [device] = useState(deviceId)
  const [doc, setDoc] = useState<SyncDoc>(emptyDoc)
  const [ready, setReady] = useState(false)
  const [dirtyTick, setDirtyTick] = useState(0)

  const [syncCode, setSyncCode] = useState(() => {
    const stored = readLocal(SYNC_CODE_KEY)
    return stored ? normalizeSyncCode(stored) : null
  })
  const [serverUrl, setServerUrlState] = useState(() => readLocal(SYNC_SERVER_KEY) ?? DEFAULT_SERVER_URL)
  const [status, setStatus] = useState<SyncStatus>(() => (syncCode ? 'idle' : 'off'))
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(() => {
    const stored = readLocal(SYNC_LAST_KEY)
    const parsed = stored ? Number(stored) : null
    return parsed && Number.isFinite(parsed) ? parsed : null
  })
  const [syncError, setSyncError] = useState<string | null>(null)
  const [room, setRoom] = useState<string | null>(null)

  const docRef = useRef(doc)
  const stampRef = useRef(0)
  const codeRef = useRef(syncCode)
  const serverRef = useRef(serverUrl)
  const busyRef = useRef(false)

  useEffect(() => {
    docRef.current = doc
  }, [doc])

  useEffect(() => {
    codeRef.current = syncCode
    if (!syncCode) {
      setRoom(null)
      return
    }
    let cancelled = false
    void deriveRoom(syncCode).then((derived) => {
      if (!cancelled) setRoom(derived)
    })
    return () => {
      cancelled = true
    }
  }, [syncCode])

  useEffect(() => {
    serverRef.current = serverUrl
  }, [serverUrl])

  /* ---------------- load ---------------- */

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const db = await dbPromise
        const stored = (await db.get('meta', 'sync-doc')) as SyncDoc | undefined
        let loaded: SyncDoc
        if (stored && stored.v === 2) {
          loaded = stored
        } else {
          // Migrate data written by versions before sync existed.
          const [routine, settings, overrides, logs] = await Promise.all([
            db.get('meta', 'routine') as Promise<Routine | undefined>,
            db.get('meta', 'settings') as Promise<Partial<Settings> | undefined>,
            db.get('meta', 'overrides') as Promise<Record<string, DayType> | undefined>,
            db.getAll('logs'),
          ])
          const logMap: Record<string, DayLog> = {}
          for (const log of logs) logMap[log.date] = log
          const legacy: AppData = {
            version: 1,
            routine: routine ?? EMPTY_ROUTINE,
            settings: { ...DEFAULT_SETTINGS, ...(settings ?? {}) },
            logs: logMap,
            overrides: overrides ?? {},
          }
          loaded = docFromAppData(legacy, device, Date.now())
        }
        if (cancelled) return
        stampRef.current = Math.max(stampRef.current, highestStamp(loaded))
        docRef.current = loaded
        setDoc(loaded)
      } catch (error) {
        console.error('Could not load saved data', error)
      } finally {
        if (!cancelled) setReady(true)
      }
      if (navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => undefined)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [device])

  const persist = useCallback(async (snapshot: SyncDoc) => {
    try {
      const db = await dbPromise
      await db.put('meta', snapshot, 'sync-doc')
    } catch (error) {
      console.error('Could not save', error)
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(() => void persist(doc), 250)
    const onHide = () => {
      if (document.hidden) void persist(docRef.current)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [doc, ready, persist])

  /* ---------------- derived ---------------- */

  const data = useMemo(() => project(doc), [doc])

  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = data.settings.theme === 'dark' || (data.settings.theme === 'system' && media.matches)
      root.classList.toggle('dark', dark)
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', dark ? '#080b16' : '#f4f5f9')
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [data.settings.theme])

  /* ---------------- mutations ---------------- */

  const stamp = useCallback(() => {
    const next = nextStamp(device, stampRef.current)
    stampRef.current = next.t
    return next
  }, [device])

  const mutate = useCallback((next: SyncDoc) => {
    docRef.current = next
    setDoc(next)
    setDirtyTick((tick) => tick + 1)
  }, [])

  const markSynced = useCallback(() => {
    const now = Date.now()
    setLastSyncAt(now)
    writeLocal(SYNC_LAST_KEY, String(now))
  }, [])

  const setBlocks = useCallback(
    (dayType: DayType, blocks: Block[]) => {
      mutate(replaceDayType(docRef.current, dayType, blocks, stamp()))
    },
    [mutate, stamp],
  )

  const upsertBlock = useCallback(
    (dayType: DayType, block: Block) => {
      mutate(putBlock(docRef.current, dayType, block, stamp()))
    },
    [mutate, stamp],
  )

  const removeBlock = useCallback(
    (dayType: DayType, id: string) => {
      void dayType
      mutate(deleteBlock(docRef.current, id, stamp()))
    },
    [mutate, stamp],
  )

  const applyTemplate = useCallback(
    (dayType: DayType, templateId: string) => {
      const template = templateById(templateId)
      if (!template) return
      const blocks = template.blocks.map((block) => ({ ...block, id: newId() }))
      mutate(replaceDayType(docRef.current, dayType, blocks, stamp()))
    },
    [mutate, stamp],
  )

  const markBlock = useCallback(
    (date: string, dayType: DayType, blockId: string, status: MarkStatus | null, planned: number) => {
      mutate(setMark(docRef.current, date, dayType, blockId, status, planned, stamp()))
    },
    [mutate, stamp],
  )

  const setNote = useCallback(
    (date: string, dayType: DayType, note: string, planned: number) => {
      mutate(setLogNote(docRef.current, date, dayType, note, planned, stamp()))
    },
    [mutate, stamp],
  )

  const setOverride = useCallback(
    (date: string, dayType: DayType | null) => {
      mutate(setDocOverride(docRef.current, date, dayType, stamp()))
    },
    [mutate, stamp],
  )

  const setSettings = useCallback(
    (patch: Partial<Settings>) => {
      let next = docRef.current
      const s = stamp()
      for (const [key, value] of Object.entries(patch)) next = setSetting(next, key, value, s)
      mutate(next)
    },
    [mutate, stamp],
  )

  /* ---------------- backup ---------------- */

  const exportData = useCallback(() => {
    return JSON.stringify({ app: 'routine', version: 2, exportedAt: new Date().toISOString(), doc: docRef.current }, null, 2)
  }, [])

  const importData = useCallback(
    (json: string): { ok: boolean; error?: string } => {
      const parsed = parseBackup(json)
      if (!parsed) return { ok: false, error: 'That file does not look like a Routine backup.' }
      docRef.current = parsed
      setDoc(parsed)
      void persist(parsed)
      setDirtyTick((tick) => tick + 1)
      return { ok: true }
    },
    [persist],
  )

  const resetAll = useCallback(() => {
    const fresh = emptyDoc()
    docRef.current = fresh
    setDoc(fresh)
    void persist(fresh)
    setDirtyTick((tick) => tick + 1)
  }, [persist])

  /* ---------------- sync ---------------- */

  const runSync = useCallback(async (): Promise<void> => {
    const code = codeRef.current
    const server = serverRef.current
    if (!code || !server || busyRef.current) return
    busyRef.current = true
    setStatus('syncing')
    setSyncError(null)
    try {
      const derivedRoom = await deriveRoom(code)
      let local = docRef.current
      let settled = false

      for (let attempt = 0; attempt < 3 && !settled; attempt += 1) {
        const remote = await pullDoc(server, derivedRoom)
        const remoteDoc = remote ? await decryptDoc(code, remote.payload) : null
        const merged = remoteDoc ? mergeDocs(local, remoteDoc) : local

        if (!sameDoc(merged, local)) {
          local = merged
          docRef.current = merged
          // Another device's clock may run ahead of this one. Adopt its highest stamp so the next
          // local edit still wins the per-record comparison instead of looking older.
          stampRef.current = Math.max(stampRef.current, highestStamp(merged))
          setDoc(merged)
          void persist(merged)
        }
        if (remoteDoc && sameDoc(merged, remoteDoc)) {
          settled = true
          break
        }

        const result = await pushDoc(server, derivedRoom, remote?.version ?? 0, await encryptDoc(code, merged))
        if (result.ok) settled = true
        // A 409 means another device wrote first: loop, pull their copy, merge, and try again.
      }

      if (!settled) throw new SyncError('Could not save — another device kept changing the routine.')
      markSynced()
      setStatus('idle')
    } catch (error) {
      setSyncError(messageOf(error))
      setStatus('error')
    } finally {
      busyRef.current = false
    }
  }, [persist, markSynced])

  const syncNow = useCallback(async () => {
    await runSync()
  }, [runSync])

  const createSyncCode = useCallback(async () => {
    const code = newSyncCode()
    const normalized = normalizeSyncCode(code)
    if (!normalized) return
    codeRef.current = normalized
    setSyncCode(normalized)
    writeLocal(SYNC_CODE_KEY, normalized)
    setStatus('idle')
    await runSync()
  }, [runSync])

  const joinSync = useCallback(
    async (input: string, strategy: JoinStrategy = 'ask'): Promise<JoinResult> => {
      const normalized = normalizeSyncCode(input)
      if (!normalized) {
        return { ok: false, error: 'That code should be 16 characters, like K7QM-3RTA-9WXD-2FHB.' }
      }
      const server = serverRef.current
      if (!server) {
        return { ok: false, error: 'Add your sync server URL first.' }
      }

      setSyncError(null)
      setStatus('syncing')
      try {
        const derivedRoom = await deriveRoom(normalized)
        const remote = await pullDoc(server, derivedRoom)
        if (!remote) {
          // A silent no-op here is the worst outcome: a typo would pair this device with an empty
          // room and nothing would ever arrive. Refuse instead.
          setStatus('idle')
          return { ok: false, error: 'No routine found for that code. Check it on the other device.' }
        }
        const remoteDoc = await decryptDoc(normalized, remote.payload)

        if (strategy === 'ask' && routineConflicts(docRef.current, remoteDoc).length > 0) {
          // Both sides built a routine out of whole cloth: merging would show every block twice.
          // Stop before writing and let the person decide which routine this device should show.
          setStatus('idle')
          return {
            ok: false,
            needsChoice: { local: routineCounts(docRef.current), room: routineCounts(remoteDoc) },
          }
        }

        let merged = mergeDocs(docRef.current, remoteDoc)
        // Another device's clock may run ahead; adopt its highest stamp so this device's edits
        // (including the tombstones below) still win the per-record comparison.
        stampRef.current = Math.max(stampRef.current, highestStamp(merged))
        if (strategy === 'adopt-remote') merged = adoptRoutine(merged, remoteDoc, stamp())

        docRef.current = merged
        setDoc(merged)
        void persist(merged)

        codeRef.current = normalized
        setSyncCode(normalized)
        writeLocal(SYNC_CODE_KEY, normalized)
        markSynced()
        setStatus('idle')
        await runSync()
        return { ok: true }
      } catch (error) {
        setStatus('error')
        setSyncError(messageOf(error))
        return { ok: false, error: messageOf(error) }
      }
    },
    [persist, runSync, stamp, markSynced],
  )

  const setServerUrl = useCallback((url: string) => {
    const trimmed = url.trim().replace(/\/+$/, '')
    setServerUrlState(trimmed)
    serverRef.current = trimmed
    writeLocal(SYNC_SERVER_KEY, trimmed || null)
  }, [])

  const stopSync = useCallback(() => {
    codeRef.current = null
    setSyncCode(null)
    writeLocal(SYNC_CODE_KEY, null)
    writeLocal(SYNC_LAST_KEY, null)
    setStatus('off')
    setSyncError(null)
    setLastSyncAt(null)
  }, [])

  // Pull on open, when the tab becomes visible again, on focus, when the connection returns,
  // and on a slow timer. A phone suspends the timer while the app is in the background, so the
  // visibility/pageshow handlers are what make an edit on the other device appear on unlock.
  useEffect(() => {
    if (!ready || !syncCode) return
    const kick = () => void runSync()
    const tick = () => {
      if (document.visibilityState === 'visible') void runSync()
    }
    const first = window.setTimeout(tick, FIRST_SYNC_DELAY_MS)
    const interval = window.setInterval(tick, SYNC_INTERVAL_MS)
    document.addEventListener('visibilitychange', kick)
    window.addEventListener('focus', kick)
    window.addEventListener('online', kick)
    window.addEventListener('pageshow', kick)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', kick)
      window.removeEventListener('focus', kick)
      window.removeEventListener('online', kick)
      window.removeEventListener('pageshow', kick)
    }
  }, [ready, syncCode, runSync])

  // Push shortly after a local change, so the other device catches up without waiting for the timer.
  useEffect(() => {
    if (!ready || !syncCode || dirtyTick === 0) return
    const timer = window.setTimeout(() => void runSync(), PUSH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [dirtyTick, ready, syncCode, runSync])

  const value = useMemo<StoreValue>(
    () => ({
      ready,
      data,
      setBlocks,
      upsertBlock,
      removeBlock,
      applyTemplate,
      markBlock,
      setNote,
      setOverride,
      setSettings,
      exportData,
      importData,
      resetAll,
      sync: {
        status,
        code: syncCode ? formatSyncCode(syncCode) : null,
        room,
        serverUrl,
        lastSyncAt,
        error: syncError,
      },
      createSyncCode,
      joinSync,
      setServerUrl,
      syncNow,
      stopSync,
    }),
    [
      ready,
      data,
      setBlocks,
      upsertBlock,
      removeBlock,
      applyTemplate,
      markBlock,
      setNote,
      setOverride,
      setSettings,
      exportData,
      importData,
      resetAll,
      status,
      syncCode,
      room,
      serverUrl,
      lastSyncAt,
      syncError,
      createSyncCode,
      joinSync,
      setServerUrl,
      syncNow,
      stopSync,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used inside AppProvider')
  return value
}
