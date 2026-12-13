import { describe, expect, it } from 'vitest'
import {
  addDays,
  clamp,
  countdownUnit,
  dateKey,
  dayTypeOf,
  formatCountdown,
  formatDuration,
  formatTime,
  minutesOfDay,
  parseTime,
  snap,
} from './time'

describe('parseTime', () => {
  it('parses 24-hour times', () => {
    expect(parseTime('09:00')).toBe(540)
    expect(parseTime('9:05')).toBe(545)
    expect(parseTime('00:00')).toBe(0)
    expect(parseTime('23:59')).toBe(1439)
  })

  it('rejects malformed or out-of-range values', () => {
    expect(parseTime('24:00')).toBeNull()
    expect(parseTime('12:60')).toBeNull()
    expect(parseTime('noon')).toBeNull()
    expect(parseTime('')).toBeNull()
  })
})

describe('formatTime', () => {
  it('formats 24-hour times with padding', () => {
    expect(formatTime(540)).toBe('09:00')
    expect(formatTime(0)).toBe('00:00')
    expect(formatTime(1439)).toBe('23:59')
  })

  it('formats 12-hour times', () => {
    expect(formatTime(0, true)).toBe('12:00 AM')
    expect(formatTime(540, true)).toBe('9:00 AM')
    expect(formatTime(720, true)).toBe('12:00 PM')
    expect(formatTime(810, true)).toBe('1:30 PM')
  })

  it('wraps minutes outside the day', () => {
    expect(formatTime(1440)).toBe('00:00')
    expect(formatTime(-60)).toBe('23:00')
  })
})

describe('formatDuration', () => {
  it('formats hours, minutes and combinations', () => {
    expect(formatDuration(0)).toBe('0 min')
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(60)).toBe('1h')
    expect(formatDuration(90)).toBe('1h 30m')
    expect(formatDuration(150)).toBe('2h 30m')
  })
})

describe('formatCountdown', () => {
  it('shows minutes below an hour and h:mm above', () => {
    expect(formatCountdown(0)).toBe('0')
    expect(formatCountdown(47)).toBe('47')
    expect(formatCountdown(60)).toBe('1:00')
    expect(formatCountdown(107)).toBe('1:47')
    expect(formatCountdown(0.2)).toBe('1')
  })

  it('labels the unit', () => {
    expect(countdownUnit(30)).toBe('min left')
    expect(countdownUnit(90)).toBe('left')
  })
})

describe('date helpers', () => {
  it('maps weekends correctly', () => {
    expect(dayTypeOf(new Date(2026, 11, 12))).toBe('weekend')
    expect(dayTypeOf(new Date(2026, 11, 13))).toBe('weekend')
    expect(dayTypeOf(new Date(2026, 11, 14))).toBe('weekday')
  })

  it('builds local date keys', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(dateKey(new Date(2026, 11, 13))).toBe('2026-12-13')
  })

  it('reads minutes from a date', () => {
    expect(minutesOfDay(new Date(2026, 0, 1, 9, 30))).toBe(570)
  })

  it('adds days across month boundaries', () => {
    expect(dateKey(addDays(new Date(2026, 0, 31), 1))).toBe('2026-02-01')
  })
})

describe('number helpers', () => {
  it('clamps and snaps', () => {
    expect(clamp(5, 0, 3)).toBe(3)
    expect(clamp(-1, 0, 3)).toBe(0)
    expect(snap(7, 5)).toBe(5)
    expect(snap(8, 5)).toBe(10)
    expect(snap(62, 15)).toBe(60)
  })
})
