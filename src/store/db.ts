import { openDB, type DBSchema } from 'idb'
import type { DayLog } from '../types'

interface RoutineDB extends DBSchema {
  meta: { key: string; value: unknown }
  logs: { key: string; value: DayLog }
}

export const dbPromise = openDB<RoutineDB>('routine', 1, {
  upgrade(db) {
    if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta')
    if (!db.objectStoreNames.contains('logs')) db.createObjectStore('logs', { keyPath: 'date' })
  },
})
