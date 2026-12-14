# Routine

A daily time-blocking app that opens on your phone and on your desktop, with the same routine on
both. You define a weekday routine and a weekend routine as time blocks; during the day it shows
what you should be doing now, what's next, and nudges you five minutes before each transition.

Built as an installable PWA with no accounts and no tracking. Data lives in the browser, and sync —
when you turn it on — is end-to-end encrypted through a ~120-line Worker you own.

## What it does

- **Today** — current block with a live countdown ring, next block, free-time gaps, one-tap
  done / skipped check-off, and a one-line daily note.
- **Plan** — a real timeline editor. Drag a block to move it, drag its top or bottom edge to resize,
  tap to edit times, title, details, category (Focus / Admin / Health / Meal / Personal) and its own
  reminder lead time. Dashed gaps can be filled with one tap.
- **Stats** — adherence, streak, kept days, a bar chart of the last 7 or 30 days, your most-skipped
  block, and recent notes. Days you didn't check in are skipped, not punished.
- **Reminders** — in-app notifications while the app is open, plus a calendar export so your phone
  reminds you even when the app is closed.
- **Two devices, one routine** — the phone and the desktop converge on the same plan and the same
  check-ins. Edits merge per block, so ticking something off on your phone never erases what you did
  at your desk. See [Sync](#sync-across-devices).
- **Desktop layout** — a top bar and a two-column Today view above 768 px, the phone layout below.

## Quick start

```sh
npm install
npm run dev
```

Open <http://localhost:5173>. Everything is usable immediately; tap a template on the empty Today
screen to see a full routine.

```sh
npm test        # 88 unit tests: time engine, schedule logic, .ics, sync merge, crypto, worker
npm run build   # type-check + production build in dist/
npm run preview # serve the production build locally
npm run icons   # regenerate PWA icons (pure Node, no image deps)
```

Deploy `dist/` to any static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages, …). No backend
is required — sync is opt-in and lives in `worker/` if you want it.

## Deploying to GitHub Pages

This repo is wired for it: `.github/workflows/deploy.yml` tests, builds and publishes on every push
to `main`.

### One-time setup

The live site is <https://padmanabh-aski.github.io/routine/>. To stand up an identical one from a
fresh clone:

```sh
gh repo create routine --public --source=. --remote=origin --push
gh api -X POST repos/<you>/routine/pages -f build_type=workflow
```

Or without `gh`: push to a new repo, then **Settings → Pages → Source: GitHub Actions**. That is the
only manual step — the workflow in `.github/workflows/deploy.yml` tests, builds and publishes on
every push to `main`.

### How the base path works

Project Pages sites are served from a subpath (`/routine/`), so asset, manifest and service worker
URLs all have to be prefixed. Rather than hard-code the repo name, the workflow asks GitHub for it:

- `actions/configure-pages` outputs `base_path` (`/routine` for a project site, empty for a user site
  or a custom domain)
- the build step passes it as `BASE_PATH`, which `vite.config.ts` normalises to `/routine/`
- that single value drives `base`, the manifest `start_url`/`scope`, and the service worker scope

Because nothing is hard-coded, renaming the repo, moving to a user site, or adding a custom domain
needs no config changes. A repository variable `BASE_PATH` overrides it if you ever need to.

Building for the subpath locally works too:

```sh
BASE_PATH=/routine/ npm run build && npm run preview
```

### Gotchas worth knowing

- **Changing the domain or repo name wipes the app's data.** IndexedDB is keyed by origin. Export a
  JSON backup from Settings before you move, then import it on the new URL.
- GitHub Pages is HTTPS-only per origin, which is exactly what service workers and iOS installs need.
- Updates arrive on the next launch (`registerType: 'autoUpdate'`). On iOS, close the app from the
  app switcher and reopen if a new version doesn't appear.

## Installing on iPhone

1. Open the deployed URL in **Safari** (not Chrome).
2. **Share → Add to Home Screen**.
3. Open Routine from the home screen and build your routines there. Note that an installed PWA has
   its own storage, separate from Safari's — build the routine inside the installed app.
4. Optional: in **Settings → Backup** export a JSON backup.

## Reminders when the app is closed

Browsers suspend closed web apps, so a PWA cannot schedule notifications for later. The bridge is
your calendar:

1. **Settings → Calendar** and tap **Both routines** (or Weekday / Weekend).
2. Open the downloaded `.ics` and choose **Add All**.

Every block becomes a weekly-repeating event (`RRULE:FREQ=WEEKLY`) with a display alarm five minutes
before it starts. Times are written as floating local times, so each device interprets them in its
own timezone. Event UIDs are stable per block, so re-exporting after an edit updates the existing
events instead of duplicating them.

The alarm lead comes from **Settings → Reminders → Default lead time**, and can be overridden per
block. If you change your routine, re-download the file and add it again.

## Your data

- Stored in **IndexedDB** (database `routine`, key `sync-doc` in the `meta` store) as a versioned
  document, with `navigator.storage.persist()` requested on load. More durable on iOS than
  `localStorage`.
- **Settings → Backup** exports a JSON file and restores one, on either the old or the new format.
- **Settings → Reset all data** clears routines, check-ins and settings.
- Without sync, everything stays on the device you typed it on. With sync, the document is merged
  through your own server — never a third party's.

## Sync across devices

Sync is opt-in and needs one small piece of infrastructure: a Cloudflare Worker that stores encrypted
blobs. This deployment already has one at `https://routine-sync.padmanabh-aski.workers.dev` (free tier,
nothing to maintain); `worker/README.md` explains how to rebuild it from scratch on another account.

1. On the first device: **Settings → Devices → Start syncing from this device**. It shows a pairing
   code like `K7QM-3RTA-9WXD-2FHB`. The live build is already pointed at the sync server, so there is
   nothing to paste.
2. On the second device: enter that code under **Join**, once.
3. Done. Both devices now pull on open, on focus, when the app becomes visible or regains the network,
   every 30 seconds, and push a couple of seconds after any change.

If the second device already has a routine of its own, joining asks which one to keep. **Use the other
device's routine** is the usual answer: it replaces this device's blocks for the same days, keeps the
check-ins, and stops both routines showing side by side. **Keep both** is there if you really want the
two merged; duplicate blocks are the expected result.

How it moves: the whole document is one encrypted blob with a version number. To sync, a device pulls
the blob, merges it record by record, and pushes the result back with the version it pulled. If another
device wrote in between, the server answers `409`, and the device repeats pull-merge-push (up to three
times) instead of overwriting. The header dot shows the last successful sync, and **Settings → Devices
→ Sync now** forces a round trip.

How it behaves:

- **The code is the key.** Everything is encrypted with AES-GCM using a key derived from it, so the
  server stores bytes it cannot read. There are no passwords and no accounts. A mistyped code is
  rejected instead of silently creating an empty room.
- **Check-ins merge, they don't overwrite.** Each block, each check-in, each note and each setting
  carries a timestamp plus a device id; merging is per record, last write wins. Marking a block done
  on the phone while the desktop marks a different one leaves both marked.
- **Deletes stick.** Removals are tombstoned, so a block deleted on one device doesn't come back from
  the other's older copy.
- **Offline is normal.** Edits keep working; the header shows a red dot if the server is unreachable
  and the next successful sync carries everything over. A phone that was asleep catches up when the
  app is opened, because iOS suspends timers in the background.
- **Leaving is safe.** *Stop syncing on this device* keeps all local data.

The Worker also enforces optimistic concurrency (`ifVersion`), so two devices writing at the same
moment can't clobber each other — the loser merges and retries.

## How it's put together

```
src/
├── types.ts                  Block, Routine, Settings, DayLog
├── lib/
│   ├── time.ts               minutes-from-midnight helpers, date keys, formatting
│   ├── schedule.ts           current/next resolution, gaps, overlaps, validation, categories
│   ├── ics.ts                RFC 5545 generation: weekly RRULE events + VALARM
│   ├── templates.ts          starter routines
│   ├── download.ts           blob download helper
│   └── sync/
│       ├── model.ts          stamped document, merge (LWW + tombstones), projection to AppData
│       ├── crypto.ts         pairing codes, HKDF key derivation, AES-GCM envelope
│       └── client.ts         the tiny GET/PUT protocol
├── store/
│   ├── AppStore.tsx          React context, mutations, persistence, sync loop
│   ├── db.ts                 IndexedDB schema (idb)
│   └── useNow.ts             ticking clock that resyncs on focus
├── components/               timeline editor, block sheet, countdown ring, tab bar, reminders
└── screens/                  Today, Plan, Stats, Settings
```

Design decisions worth knowing:

- Times are **integers (minutes from midnight)**, never `Date` objects in the model — this keeps the
  edge cases testable. Blocks cannot cross midnight.
- The UI renders **projected** data; the stored document is the sync-friendly one with timestamps and
  tombstones. `project()` is pure and covered by tests, so the two never drift.
- `scheduleState()` treats a block as current when `start <= now < end`, so a block hand-off at
  12:00 belongs to the block that starts at 12:00. Overlaps resolve to the block that started last.
- Persistence is debounced 250 ms and flushed on `visibilitychange`, so closing the tab doesn't lose
  the last tap.

## Limitations / next steps

- In-app notifications only fire while the app is running (platform limitation).
- Sync has no conflicts to speak of by design, but it is not realtime: expect up to 30 seconds on an
  idle device, or an instant pull when you switch to it.
- A Web Push backend (VAPID + a per-minute scheduler) is the next step: it would turn the calendar
  bridge into true push. The Worker is the obvious place to host the scheduler.
- Possible follow-ups: a dynamic calendar subscription feed (`webcal://`), focus mode, a "shift the
  rest of my day by 15 minutes" action, and editable templates.
