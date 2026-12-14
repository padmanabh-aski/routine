import { useState } from 'react'
import { useStore, type JoinStrategy } from '../store/AppStore'
import type { DayType } from '../types'
import { CopyIcon, RefreshIcon, SyncIcon } from '../components/icons'

function ago(timestamp: number | null, now = Date.now()): string {
  if (!timestamp) return 'not synced yet'
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000))
  if (seconds < 10) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

function describeCounts(counts: Record<DayType, number>): string {
  const parts = (['weekday', 'weekend'] as const)
    .filter((dayType) => counts[dayType] > 0)
    .map((dayType) => `${dayType} ${counts[dayType]}`)
  return parts.length > 0 ? parts.join(' · ') : 'nothing yet'
}

export function SyncSettings() {
  const { sync, createSyncCode, joinSync, setServerUrl, syncNow, stopSync } = useStore()
  const [joinValue, setJoinValue] = useState('')
  const [serverDraft, setServerDraft] = useState(sync.serverUrl)
  const [busy, setBusy] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<{ local: Record<DayType, number>; room: Record<DayType, number> } | null>(
    null,
  )
  const [copied, setCopied] = useState(false)
  const [editingServer, setEditingServer] = useState(!sync.serverUrl)

  const paired = Boolean(sync.code)
  const statusLabel =
    sync.status === 'syncing'
      ? 'Syncing…'
      : sync.status === 'error'
        ? 'Needs attention'
        : paired
          ? sync.lastSyncAt
            ? `Synced ${ago(sync.lastSyncAt)}`
            : 'Waiting for first sync'
          : 'Off'

  const statusColor =
    sync.status === 'error' ? 'var(--danger)' : sync.status === 'syncing' ? 'var(--warn)' : paired ? 'var(--good)' : 'var(--muted)'

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const saveServer = () => {
    setServerUrl(serverDraft)
    setEditingServer(false)
  }

  const resolveJoin = async (strategy: JoinStrategy) => {
    setBusy(true)
    setJoinError(null)
    const result = await joinSync(joinValue, strategy)
    setBusy(false)
    if (!result.ok) {
      setJoinError(result.error ?? 'Could not join.')
      return
    }
    setConflict(null)
    setJoinValue('')
  }

  return (
    <div className="px-4 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <SyncIcon width={15} height={15} /> Sync between devices
          </p>
          <p className="muted mt-0.5 text-xs leading-relaxed">
            Keep the phone and the desktop on one routine — edits and check-ins included.
          </p>
        </div>
        <span className="pill shrink-0" style={{ color: statusColor, borderColor: statusColor }}>
          {statusLabel}
        </span>
      </div>

      {editingServer || !sync.serverUrl ? (
        <div className="mt-3">
          <label className="label" htmlFor="sync-server">
            Sync server
          </label>
          <p className="muted mt-1 text-[11px] leading-relaxed">
            Routine has no backend of its own — you run a tiny one (see <code>worker/README.md</code>). Paste its address
            here, or set <code>VITE_SYNC_URL</code> when building.
          </p>
          <div className="mt-2 flex gap-2">
            <input
              id="sync-server"
              className="field flex-1"
              value={serverDraft}
              placeholder="https://routine-sync.you.workers.dev"
              autoComplete="url"
              spellCheck={false}
              onChange={(event) => setServerDraft(event.target.value)}
            />
            <button type="button" className="btn btn-soft" onClick={saveServer} disabled={!serverDraft.trim()}>
              Save
            </button>
          </div>
        </div>
      ) : null}

      {sync.error && (
        <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--danger)' }}>
          {sync.error}
        </p>
      )}

      {paired ? (
        <>
          <div className="mt-3 rounded-xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}>
            <p className="label">Pairing code</p>
            <p className="mt-1 font-mono text-[17px] font-semibold tracking-[0.14em] select-all">{sync.code}</p>
            <p className="muted mt-1 text-[11px] leading-relaxed">
              Enter this on your other device to connect it. It also encrypts your data — the server only ever stores
              scrambled bytes.
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-soft" onClick={() => void copy(sync.code ?? '')}>
                <CopyIcon width={15} height={15} /> {copied ? 'Copied' : 'Copy code'}
              </button>
              <button
                type="button"
                className="btn btn-soft"
                disabled={sync.status === 'syncing'}
                onClick={() => void syncNow()}
              >
                <RefreshIcon width={15} height={15} /> Sync now
              </button>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <button type="button" className="text-xs underline" style={{ color: 'var(--muted)' }} onClick={stopSync}>
              Stop syncing on this device
            </button>
            <button
              type="button"
              className="text-xs underline"
              style={{ color: 'var(--muted)' }}
              onClick={() => setEditingServer(true)}
            >
              Change server
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="mt-3">
            <button
              type="button"
              className="btn btn-primary w-full"
              disabled={!sync.serverUrl || busy}
              onClick={async () => {
                setBusy(true)
                await createSyncCode()
                setBusy(false)
              }}
            >
              <SyncIcon width={16} height={16} /> Start syncing from this device
            </button>
            {!sync.serverUrl && (
              <p className="muted mt-1.5 text-center text-[11px]">Add a sync server address above first.</p>
            )}
          </div>

          <div className="my-3.5 flex items-center gap-2">
            <div className="h-px flex-1" style={{ background: 'var(--border)' }} />
            <span className="muted text-[10px] tracking-wider uppercase">or join</span>
            <div className="h-px flex-1" style={{ background: 'var(--border)' }} />
          </div>

          <form
            onSubmit={async (event) => {
              event.preventDefault()
              setBusy(true)
              setJoinError(null)
              const result = await joinSync(joinValue)
              setBusy(false)
              if (result.needsChoice) {
                setConflict(result.needsChoice)
              } else if (!result.ok) {
                setJoinError(result.error ?? 'Could not join.')
              } else {
                setJoinValue('')
              }
            }}
          >
            <label className="label" htmlFor="sync-code">
              Pairing code from your other device
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="sync-code"
                className="field flex-1 font-mono tracking-[0.1em] uppercase"
                value={joinValue}
                placeholder="K7QM-3RTA-9WXD-2FHB"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                onChange={(event) => {
                  setJoinValue(event.target.value)
                  if (conflict) setConflict(null)
                }}
              />
              <button type="submit" className="btn btn-soft" disabled={busy || joinValue.trim().length < 16}>
                Join
              </button>
            </div>
            {(joinError || (sync.error && sync.code === null)) && (
              <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }}>
                {joinError ?? sync.error}
              </p>
            )}
          </form>

          {conflict && (
            <div
              className="mt-3 rounded-xl border p-3"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}
            >
              <p className="text-sm font-medium">This device already has a routine</p>
              <p className="muted mt-1 text-[11px] leading-relaxed">
                This device: <strong>{describeCounts(conflict.local)}</strong> · Other device:{' '}
                <strong>{describeCounts(conflict.room)}</strong>. Both devices can only show one routine per day.
                Taking the other device&apos;s keeps your check-ins and removes the duplicates; keeping both puts
                the two routines side by side.
              </p>
              <div className="mt-2.5 grid gap-2">
                <button
                  type="button"
                  className="btn btn-primary w-full"
                  disabled={busy}
                  onClick={() => void resolveJoin('adopt-remote')}
                >
                  Use the other device&apos;s routine
                </button>
                <button
                  type="button"
                  className="btn btn-soft w-full"
                  disabled={busy}
                  onClick={() => void resolveJoin('merge-both')}
                >
                  Keep both routines
                </button>
              </div>
              <button
                type="button"
                className="mt-2 text-[11px] underline"
                style={{ color: 'var(--muted)' }}
                onClick={() => setConflict(null)}
              >
                Cancel
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
