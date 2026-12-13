export type DayType = 'weekday' | 'weekend'

export type Category = 'focus' | 'admin' | 'health' | 'meal' | 'personal'

export type MarkStatus = 'done' | 'skipped'

export interface Block {
  id: string
  /** Minutes from midnight, 0..1440 */
  start: number
  /** Minutes from midnight, 0..1440, always > start */
  end: number
  title: string
  details?: string
  category: Category
  /** Overrides the global reminder lead time for this block */
  reminderLeadMin?: number
}

export interface Routine {
  weekday: Block[]
  weekend: Block[]
}

export interface Settings {
  leadMinutes: number
  theme: 'system' | 'light' | 'dark'
  hour12: boolean
}

export interface DayLog {
  date: string
  dayType: DayType
  marks: Record<string, MarkStatus>
  /** Number of blocks planned when the day was first touched */
  planned: number
  note?: string
}

export interface AppData {
  version: 1
  routine: Routine
  settings: Settings
  logs: Record<string, DayLog>
  /** Manual weekday/weekend override for a specific date */
  overrides: Record<string, DayType>
}
