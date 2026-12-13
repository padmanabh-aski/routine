import { format } from 'date-fns'
import type { DayType } from '../types'

export const MINUTES_PER_DAY = 24 * 60

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** Parses "9:00", "09:00" into minutes from midnight. Returns null when invalid. */
export function parseTime(input: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(input.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

/** Formats minutes from midnight as "09:00" (24h) or "9:00 AM" (12h). */
export function formatTime(minutes: number, hour12 = false): string {
  const wrapped = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const hours = Math.floor(wrapped / 60)
  const mins = wrapped % 60
  if (!hour12) return `${pad2(hours)}:${pad2(mins)}`
  const suffix = hours < 12 ? 'AM' : 'PM'
  const hours12 = hours % 12 === 0 ? 12 : hours % 12
  return `${hours12}:${pad2(mins)} ${suffix}`
}

/** "1h 20m", "45 min", "2h" */
export function formatDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes))
  if (mins === 0) return '0 min'
  const hours = Math.floor(mins / 60)
  const rest = mins % 60
  if (hours && rest) return `${hours}h ${rest}m`
  if (hours) return `${hours}h`
  return `${rest} min`
}

/** Compact countdown value: "1:47" or "47" */
export function formatCountdown(totalMinutes: number): string {
  const mins = Math.max(0, Math.ceil(totalMinutes))
  const hours = Math.floor(mins / 60)
  const rest = mins % 60
  return hours > 0 ? `${hours}:${pad2(rest)}` : `${mins}`
}

export function countdownUnit(totalMinutes: number): string {
  return totalMinutes >= 60 ? 'left' : 'min left'
}

/** Local calendar date key, e.g. "2026-12-13" */
export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function dayTypeOf(date: Date): DayType {
  const day = date.getDay()
  return day === 0 || day === 6 ? 'weekend' : 'weekday'
}

export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes()
}

export function formatDateLabel(date: Date): string {
  return format(date, 'EEEE, d MMMM')
}

export function formatDateShort(date: Date): string {
  return format(date, 'EEE d MMM')
}

export function formatWeekdayLabel(date: Date): string {
  return format(date, 'EEEE')
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Rounds to the nearest step (used for 5-minute drag snapping). */
export function snap(value: number, step = 5): number {
  return Math.round(value / step) * step
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function isSameDate(a: Date, b: Date): boolean {
  return dateKey(a) === dateKey(b)
}
