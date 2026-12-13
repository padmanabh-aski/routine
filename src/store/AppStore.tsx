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
import { sortBlocks } from '../lib/schedule'
import type { AppData, Block, DayLog, DayType, MarkStatus, Routine, Settings } from '../types'
import { dbPromise } from './db'

const DEFAULT_SETTINGS: Settings = {
  leadMinutes: 5,
  theme: 'system',
  hour12: false,
}

const EMPTY_ROUTINE: Routine = { weekday: [], weekend: [] }

const DEFAULT_DATA: AppData = {
  version: 1,
  routine: EMPTY_ROUTINE,
  settings: DEFAULT_SETTINGS,
  logs: {},
  overrides: {},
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
  importData: (json: string) => { ok: boolean; error?: string }
  resetAll: () => void
}

const StoreContext = createContext<StoreValue | null>(null)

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

/** Accepts only a recognizable backup file. */
function parseBackup(json: string): AppData | null {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const candidate = raw as Partial<AppData>
  if (!candidate.routine || typeof candidate.routine !== 'object') return null
  const weekday = Array.isArray(candidate.routine.weekday) ? candidate.routine.weekday.filter(isBlock) : null
  const weekend = Array.isArray(candidate.routine.weekend) ? candidate.routine.weekend.filter(isBlock) : null
  if (!weekday || !weekend) return null

  const settings: Settings = { ...DEFAULT_SETTINGS, ...(candidate.settings ?? {}) }
  return {
    version: 1,
    routine: { weekday, weekend },
    settings,
    logs: candidate.logs && typeof candidate.logs === 'object' ? (candidate.logs as Record<string, DayLog>) : {},
    overrides:
      candidate.overrides && typeof candidate.overrides === 'object'
        ? (candidate.overrides as Record<string, DayType>)
        : {},
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(DEFAULT_DATA)
  const [ready, setReady] = useState(false)
  const dataRef = useRef(data)

  useEffect(() => {
    dataRef.current = data
  }, [data])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const db = await dbPromise
        const [routine, settings, overrides, logs] = await Promise.all([
          db.get('meta', 'routine') as Promise<Routine | undefined>,
          db.get('meta', 'settings') as Promise<Partial<Settings> | undefined>,
          db.get('meta', 'overrides') as Promise<Record<string, DayType> | undefined>,
          db.getAll('logs'),
        ])
        if (cancelled) return
        const logMap: Record<string, DayLog> = {}
        for (const log of logs) logMap[log.date] = log
        setData({
          version: 1,
          routine: routine ?? EMPTY_ROUTINE,
          settings: { ...DEFAULT_SETTINGS, ...(settings ?? {}) },
          logs: logMap,
          overrides: overrides ?? {},
        })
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
  }, [])

  const persist = useCallback(async (snapshot: AppData) => {
    try {
      const db = await dbPromise
      const tx = db.transaction(['meta', 'logs'], 'readwrite')
      const meta = tx.objectStore('meta')
      const logs = tx.objectStore('logs')
      meta.put(snapshot.routine, 'routine')
      meta.put(snapshot.settings, 'settings')
      meta.put(snapshot.overrides, 'overrides')
      for (const log of Object.values(snapshot.logs)) logs.put(log)
      await tx.done
    } catch (error) {
      console.error('Could not save', error)
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(() => void persist(data), 250)
    const onHide = () => {
      if (document.hidden) void persist(dataRef.current)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [data, ready, persist])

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

  const setBlocks = useCallback((dayType: DayType, blocks: Block[]) => {
    setData((prev) => ({
      ...prev,
      routine: { ...prev.routine, [dayType]: sortBlocks(blocks) },
    }))
  }, [])

  const upsertBlock = useCallback((dayType: DayType, block: Block) => {
    setData((prev) => {
      const existing = prev.routine[dayType]
      const index = existing.findIndex((entry) => entry.id === block.id)
      const next =
        index === -1 ? [...existing, block] : existing.map((entry) => (entry.id === block.id ? block : entry))
      return { ...prev, routine: { ...prev.routine, [dayType]: sortBlocks(next) } }
    })
  }, [])

  const removeBlock = useCallback((dayType: DayType, id: string) => {
    setData((prev) => ({
      ...prev,
      routine: {
        ...prev.routine,
        [dayType]: prev.routine[dayType].filter((entry) => entry.id !== id),
      },
    }))
  }, [])

  const applyTemplate = useCallback((dayType: DayType, templateId: string) => {
    const template = templateById(templateId)
    if (!template) return
    const blocks = template.blocks.map((block) => ({ ...block, id: newId() }))
    setData((prev) => ({ ...prev, routine: { ...prev.routine, [dayType]: sortBlocks(blocks) } }))
  }, [])

  const markBlock = useCallback(
    (date: string, dayType: DayType, blockId: string, status: MarkStatus | null, planned: number) => {
      setData((prev) => {
        const existing = prev.logs[date]
        const marks = { ...(existing?.marks ?? {}) }
        if (status) marks[blockId] = status
        else delete marks[blockId]
        const log: DayLog = {
          date,
          dayType,
          marks,
          planned: Math.max(existing?.planned ?? 0, planned),
          note: existing?.note,
        }
        return { ...prev, logs: { ...prev.logs, [date]: log } }
      })
    },
    [],
  )

  const setNote = useCallback((date: string, dayType: DayType, note: string, planned: number) => {
    setData((prev) => {
      const existing = prev.logs[date]
      const log: DayLog = {
        date,
        dayType: existing?.dayType ?? dayType,
        marks: existing?.marks ?? {},
        planned: Math.max(existing?.planned ?? 0, planned),
        note: note.trim() ? note : undefined,
      }
      return { ...prev, logs: { ...prev.logs, [date]: log } }
    })
  }, [])

  const setOverride = useCallback((date: string, dayType: DayType | null) => {
    setData((prev) => {
      const overrides = { ...prev.overrides }
      if (dayType) overrides[date] = dayType
      else delete overrides[date]
      return { ...prev, overrides }
    })
  }, [])

  const setSettings = useCallback((patch: Partial<Settings>) => {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }))
  }, [])

  const importData = useCallback(
    (json: string): { ok: boolean; error?: string } => {
      const parsed = parseBackup(json)
      if (!parsed) return { ok: false, error: 'That file does not look like a Routine backup.' }
      setData(parsed)
      void persist(parsed)
      return { ok: true }
    },
    [persist],
  )

  const resetAll = useCallback(() => {
    const fresh: AppData = { ...DEFAULT_DATA, routine: { weekday: [], weekend: [] }, logs: {} }
    setData(fresh)
    void (async () => {
      const db = await dbPromise
      await db.clear('logs')
      await persist(fresh)
    })()
  }, [persist])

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
      importData,
      resetAll,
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
      importData,
      resetAll,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used inside AppProvider')
  return value
}
