import type { Block, DayType, Routine } from '../types'
import { pad2 } from './time'

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const WEEKDAY_DAYS = [1, 2, 3, 4, 5]
const WEEKEND_DAYS = [6, 0]

export interface IcsOptions {
  dayTypes?: DayType[]
  leadMinutes?: number
  now?: Date
  calendarName?: string
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

function utcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  )
}

/** Floating local date-time (no TZID), so every calendar interprets it in its own local time. */
function floatingDateTime(date: Date, minutes: number): string {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `T${pad2(Math.floor(minutes / 60))}${pad2(minutes % 60)}00`
  )
}

function anchorDate(from: Date, days: number[]): Date {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  for (let i = 0; i < 8; i += 1) {
    if (days.includes(date.getDay())) return date
    date.setDate(date.getDate() + 1)
  }
  return date
}

/** RFC 5545 line folding at 75 octets. */
function foldLine(line: string): string {
  const encoder = new TextEncoder()
  if (encoder.encode(line).length <= 75) return line
  const parts: string[] = []
  let current = ''
  let bytes = 0
  let limit = 75
  for (const char of line) {
    const size = encoder.encode(char).length
    if (bytes + size > limit) {
      parts.push(current)
      current = char
      bytes = size
      limit = 74
    } else {
      current += char
      bytes += size
    }
  }
  if (current) parts.push(current)
  return parts.join('\r\n ')
}

function eventLines(block: Block, anchor: Date, byDay: string, leadMinutes: number, stamp: string): string[] {
  const lead = block.reminderLeadMin ?? leadMinutes
  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:routine-${block.id}@routine.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${floatingDateTime(anchor, block.start)}`,
    `DTEND:${floatingDateTime(anchor, block.end)}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
    `SUMMARY:${escapeText(block.title)}`,
  ]
  if (block.details) lines.push(`DESCRIPTION:${escapeText(block.details)}`)
  lines.push('TRANSP:OPAQUE')
  if (lead > 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(`${block.title} starts in ${lead} minutes`)}`,
      `TRIGGER:-PT${lead}M`,
      'END:VALARM',
    )
  }
  lines.push('END:VEVENT')
  return lines
}

/**
 * Builds a calendar file with one weekly-repeating event per block.
 * Each event carries a display alarm `leadMinutes` before it starts.
 */
export function buildIcs(routine: Routine, options: IcsOptions = {}): string {
  const { dayTypes = ['weekday', 'weekend'], leadMinutes = 5, now = new Date() } = options
  const stamp = utcStamp(now)
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Routine//Daily Time Blocks//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(options.calendarName ?? 'Routine')}`,
  ]

  for (const dayType of dayTypes) {
    const days = dayType === 'weekday' ? WEEKDAY_DAYS : WEEKEND_DAYS
    const byDay = days.map((day) => DAY_CODES[day]).join(',')
    const anchor = anchorDate(now, days)
    for (const block of routine[dayType]) {
      lines.push(...eventLines(block, anchor, byDay, leadMinutes, stamp))
    }
  }

  lines.push('END:VCALENDAR')
  return `${lines.map(foldLine).join('\r\n')}\r\n`
}

export function icsFilename(dayTypes: DayType[]): string {
  if (dayTypes.length === 2) return 'routine.ics'
  return `routine-${dayTypes[0]}.ics`
}
