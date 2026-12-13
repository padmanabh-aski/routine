import { describe, expect, it } from 'vitest'
import { buildIcs, icsFilename } from './ics'
import type { Routine } from '../types'

const routine: Routine = {
  weekday: [
    {
      id: 'w-focus',
      start: 540,
      end: 720,
      title: 'Deep focus, part 1',
      category: 'focus',
      details: 'Phone away.\nOne task only.',
    },
    { id: 'w-lunch', start: 720, end: 765, title: 'Lunch', category: 'meal' },
  ],
  weekend: [{ id: 'e-walk', start: 600, end: 660, title: 'Long walk', category: 'health' }],
}

const weekendDay = new Date(2026, 11, 13, 10, 0, 0)

describe('buildIcs', () => {
  it('creates one event per block across both day types', () => {
    const ics = buildIcs(routine, { now: weekendDay })
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3)
    expect(ics.match(/END:VEVENT/g)).toHaveLength(3)
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true)
  })

  it('uses weekly rules per day type', () => {
    const ics = buildIcs(routine, { now: weekendDay })
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=SA,SU')
  })

  it('anchors events on the next matching weekday using floating local time', () => {
    const ics = buildIcs(routine, { now: weekendDay })
    // Sunday 13 Dec 2026 -> weekday routine starts Monday 14 Dec, 09:00 local
    expect(ics).toContain('DTSTART:20261214T090000')
    expect(ics).toContain('DTEND:20261214T120000')
    // Weekend routine anchors on the same Sunday
    expect(ics).toContain('DTSTART:20261213T100000')
    expect(ics).not.toContain('TZID=')
    for (const line of ics.split('\r\n')) {
      if (line.startsWith('DTSTART:') || line.startsWith('DTEND:')) {
        expect(line.endsWith('Z')).toBe(false)
      }
    }
  })

  it('adds a 5 minute display alarm by default', () => {
    const ics = buildIcs(routine, { now: weekendDay })
    expect(ics.match(/TRIGGER:-PT5M/g)).toHaveLength(3)
    expect(ics).toContain('DESCRIPTION:Deep focus\\, part 1 starts in 5 minutes')
  })

  it('honours a custom lead time and per-block override', () => {
    const withOverride: Routine = {
      weekday: [{ ...routine.weekday[0], reminderLeadMin: 15 }, routine.weekday[1]],
      weekend: routine.weekend,
    }
    const ics = buildIcs(withOverride, { now: weekendDay, leadMinutes: 10 })
    expect(ics).toContain('TRIGGER:-PT15M')
    expect(ics).toContain('TRIGGER:-PT10M')
  })

  it('escapes separators and newlines', () => {
    const ics = buildIcs(routine, { now: weekendDay })
    expect(ics).toContain('SUMMARY:Deep focus\\, part 1')
    expect(ics).toContain('DESCRIPTION:Phone away.\\nOne task only.')
  })

  it('emits stable UIDs', () => {
    const a = buildIcs(routine, { now: weekendDay })
    const b = buildIcs(routine, { now: new Date(2026, 12, 1) })
    expect(a).toContain('UID:routine-w-focus@routine.local')
    expect(b).toContain('UID:routine-w-focus@routine.local')
  })

  it('filters by day type', () => {
    expect(buildIcs(routine, { now: weekendDay, dayTypes: ['weekend'] }).match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(buildIcs(routine, { now: weekendDay, dayTypes: ['weekday'] }).match(/BEGIN:VEVENT/g)).toHaveLength(2)
  })

  it('folds every line to 75 octets or fewer', () => {
    const long: Routine = {
      weekday: [
        {
          id: 'long',
          start: 540,
          end: 600,
          title: 'A very long block title that keeps going well past the recommended line length for iCalendar content lines',
          category: 'focus',
        },
      ],
      weekend: [],
    }
    const ics = buildIcs(long, { now: weekendDay })
    const encoder = new TextEncoder()
    for (const line of ics.split('\r\n')) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75)
    }
    expect(ics).toContain('\r\n ')
  })

  it('uses CRLF line endings', () => {
    const ics = buildIcs(routine, { now: weekendDay })
    expect(ics.split('\r\n').length).toBeGreaterThan(10)
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n')
  })
})

describe('icsFilename', () => {
  it('names files by scope', () => {
    expect(icsFilename(['weekday', 'weekend'])).toBe('routine.ics')
    expect(icsFilename(['weekday'])).toBe('routine-weekday.ics')
    expect(icsFilename(['weekend'])).toBe('routine-weekend.ics')
  })
})
