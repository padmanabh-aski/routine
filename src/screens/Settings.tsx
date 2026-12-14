import { useRef, useState, type ReactNode } from 'react'
import type { DayType } from '../types'
import { buildIcs, icsFilename } from '../lib/ics'
import { downloadFile } from '../lib/download'
import {
  isIOS,
  isStandalone,
  notificationPermission,
  requestNotificationPermission,
  showNotification,
} from '../lib/notify'
import { dateKey } from '../lib/time'
import { useStore } from '../store/AppStore'
import { BellIcon, CalendarIcon, DownloadIcon, UploadIcon } from '../components/icons'
import { SyncSettings } from './SyncSettings'

const LEAD_OPTIONS = [0, 5, 10, 15, 30]

export function Settings() {
  const { data, sync, setSettings, exportData, importData, resetAll } = useStore()
  const [permission, setPermission] = useState(notificationPermission())
  const [importMessage, setImportMessage] = useState<{ text: string; ok: boolean } | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const { settings, routine } = data
  const installed = isStandalone()

  const exportCalendar = (dayTypes: DayType[]) => {
    const ics = buildIcs(routine, { dayTypes, leadMinutes: settings.leadMinutes })
    downloadFile(icsFilename(dayTypes), ics, 'text/calendar;charset=utf-8')
  }

  const exportBackup = () => {
    downloadFile(`routine-backup-${dateKey(new Date())}.json`, exportData(), 'application/json')
  }

  return (
    <div>
      <header>
        <p className="muted text-[11px] font-semibold tracking-wider uppercase">Settings</p>
        <h1 className="mt-0.5 text-[22px] font-semibold tracking-tight">Make it yours</h1>
      </header>

      {/* Columns rather than a grid: settings cards vary a lot in height and a grid leaves holes. */}
      <div className="mt-5 space-y-5 md:columns-2 md:gap-5 md:space-y-0">
      {!installed && (
        <section className="card p-4 md:mb-5 md:break-inside-avoid">
          <div className="flex items-start gap-3">
            <div
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <DownloadIcon width={18} height={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">Install Routine</h2>
              <p className="muted mt-1 text-xs leading-relaxed">
                {isIOS()
                  ? 'In Safari, tap Share, then “Add to Home Screen”. It then opens full-screen, works offline, and can show notifications.'
                  : 'Use your browser’s “Install app” option. It then opens in its own window and works offline.'}
              </p>
            </div>
          </div>
        </section>
      )}

      <Group title="Reminders">
        <div className="px-4 py-3.5">
          <p className="text-sm font-medium">Default lead time</p>
          <p className="muted mt-0.5 text-xs">How early the “up next” reminder fires.</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {LEAD_OPTIONS.map((minutes) => {
              const active = settings.leadMinutes === minutes
              return (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => setSettings({ leadMinutes: minutes })}
                  className="rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    color: active ? 'var(--accent)' : 'var(--muted)',
                    background: active ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  {minutes === 0 ? 'Off' : `${minutes} min`}
                </button>
              )
            })}
          </div>
        </div>

        <Divider />

        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <BellIcon width={15} height={15} /> In-app notifications
              </p>
              <p className="muted mt-0.5 text-xs">
                {permission === 'granted'
                  ? 'On — reminders fire while Routine is open.'
                  : permission === 'denied'
                    ? 'Blocked in your browser settings.'
                    : permission === 'unsupported'
                      ? 'Not supported in this browser.'
                      : 'Off — allow notifications to get nudges while the app is open.'}
              </p>
            </div>
            <span
              className="pill shrink-0"
              style={{
                color: permission === 'granted' ? 'var(--good)' : 'var(--muted)',
                borderColor: permission === 'granted' ? 'var(--good)' : 'var(--border)',
              }}
            >
              {permission === 'granted' ? 'On' : 'Off'}
            </span>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="btn btn-soft flex-1"
              disabled={permission === 'granted' || permission === 'unsupported'}
              onClick={async () => {
                const result = await requestNotificationPermission()
                setPermission(result)
                if (result === 'granted') {
                  void showNotification('Reminders are on', 'You’ll get a nudge before each block.', 'welcome')
                }
              }}
            >
              {permission === 'denied' ? 'Re-request permission' : 'Enable notifications'}
            </button>
            <button
              type="button"
              className="btn btn-soft"
              disabled={permission !== 'granted'}
              onClick={() => void showNotification('Test reminder', 'This is what a block reminder looks like.', 'test')}
            >
              Test
            </button>
          </div>
          <p className="muted mt-2.5 text-[11px] leading-relaxed">
            Browsers stop web apps when they’re closed, so these only fire while Routine is running. For reminders with
            the app closed — including on your phone — add your routine to Apple Calendar below.
          </p>
        </div>
      </Group>

      <Group title="Devices">
        <SyncSettings />
      </Group>

      <Group title="Calendar (works when closed)">
        <div className="px-4 py-3.5">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <CalendarIcon width={15} height={15} /> Add routine to your calendar
          </p>
          <p className="muted mt-1 text-xs leading-relaxed">
            Each block becomes a weekly-repeating event with a {settings.leadMinutes || 5}-minute alert. Your calendar
            app then reminds you even when Routine is closed.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="btn btn-primary col-span-2"
              onClick={() => exportCalendar(['weekday', 'weekend'])}
            >
              <DownloadIcon width={16} height={16} /> Both routines
            </button>
            <button type="button" className="btn btn-soft" onClick={() => exportCalendar(['weekday'])}>
              Weekday
            </button>
            <button type="button" className="btn btn-soft" onClick={() => exportCalendar(['weekend'])}>
              Weekend
            </button>
          </div>
          <ol className="muted mt-3 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed">
            <li>Download the file (on iPhone, open it in Safari if it doesn’t prompt).</li>
            <li>Tap the downloaded file, then “Add All”.</li>
            <li>Events repeat weekly and update when you re-download after editing.</li>
          </ol>
        </div>
      </Group>

      <Group title="Appearance">
        <div className="px-4 py-3.5">
          <p className="text-sm font-medium">Theme</p>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl p-1" style={{ background: 'var(--surface-2)' }}>
            {(['system', 'light', 'dark'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setSettings({ theme: value })}
                className="rounded-lg py-1.5 text-xs font-medium capitalize transition"
                style={{
                  background: settings.theme === value ? 'var(--surface)' : 'transparent',
                  color: settings.theme === value ? 'var(--text)' : 'var(--muted)',
                }}
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        <Divider />

        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div>
            <p className="text-sm font-medium">12-hour time</p>
            <p className="muted mt-0.5 text-xs">Show 9:00 AM instead of 09:00.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.hour12}
            aria-label="12-hour time"
            onClick={() => setSettings({ hour12: !settings.hour12 })}
            className="relative h-7 w-12 shrink-0 rounded-full transition"
            style={{ background: settings.hour12 ? 'var(--accent)' : 'var(--surface-2)' }}
          >
            <span
              className="absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow transition-transform"
              style={{ transform: settings.hour12 ? 'translateX(20px)' : 'none' }}
            />
          </button>
        </div>
      </Group>

      <Group title="Your data">
        <div className="px-4 py-3.5">
          <p className="text-sm font-medium">Backup & restore</p>
          <p className="muted mt-1 text-xs leading-relaxed">
            {sync.code
              ? 'A backup is still worth keeping: it restores everything in one file if you ever leave sync behind.'
              : 'Everything lives on this device. Export a backup before clearing browser data or switching phones.'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-soft" onClick={exportBackup}>
              <DownloadIcon width={16} height={16} /> Export
            </button>
            <button type="button" className="btn btn-soft" onClick={() => fileInput.current?.click()}>
              <UploadIcon width={16} height={16} /> Import
            </button>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              const result = importData(await file.text())
              setImportMessage(
                result.ok ? { text: 'Backup restored.', ok: true } : { text: result.error ?? 'Import failed.', ok: false },
              )
            }}
          />
          {importMessage && (
            <p
              className="mt-2 text-xs"
              style={{ color: importMessage.ok ? 'var(--good)' : 'var(--danger)' }}
            >
              {importMessage.text}
            </p>
          )}
        </div>

        <Divider />

        <div className="px-4 py-3.5">
          <p className="text-sm font-medium">Start over</p>
          <p className="muted mt-1 text-xs">Deletes both routines, all check-ins and settings on this device.</p>
          {confirmReset ? (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="btn btn-danger flex-1"
                onClick={() => {
                  resetAll()
                  setConfirmReset(false)
                }}
              >
                Yes, delete everything
              </button>
              <button type="button" className="btn btn-soft" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-danger mt-3 w-full" onClick={() => setConfirmReset(true)}>
              Reset all data
            </button>
          )}
        </div>
      </Group>

      </div>

      <p className="muted mt-5 pb-2 text-center text-[11px]">
        Routine 1.0 · times follow your device clock and timezone
      </p>
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5 md:mb-5 md:break-inside-avoid">
      <h2 className="label px-1">{title}</h2>
      <div className="card" style={{ borderColor: 'var(--border)' }}>
        {children}
      </div>
    </section>
  )
}

function Divider() {
  return <div className="h-px" style={{ background: 'var(--border)' }} />
}
