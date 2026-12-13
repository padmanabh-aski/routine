# Routine

A phone-first, local-only daily time-blocking app. You define a weekday routine and a weekend
routine as time blocks; during the day it shows what you should be doing now, what's next, and
nudges you five minutes before each transition.

Built as an installable PWA: no accounts, no server, no tracking. Data lives in the browser.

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

## Quick start

```sh
npm install
npm run dev
```

Open <http://localhost:5173>. Everything is usable immediately; tap a template on the empty Today
screen to see a full routine.

```sh
npm test        # 44 unit tests for the time engine, schedule logic and .ics generation
npm run build   # type-check + production build in dist/
npm run preview # serve the production build locally
npm run icons   # regenerate PWA icons (pure Node, no image deps)
```

Deploy `dist/` to any static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages, …). No backend
is required.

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

- Stored in **IndexedDB** (database `routine`: `meta` + `logs`), with `navigator.storage.persist()`
  requested on load. This is more durable on iOS than `localStorage`.
- **Settings → Backup** exports a JSON file and restores one.
- **Settings → Reset all data** clears routines, check-ins and settings.
- There is no sync: the assumption is that the phone is where you check in. Editing on desktop and
  checking in on the phone keeps the routine aligned through the calendar export, but the two
  copies of history are independent until a sync backend exists.

## How it's put together

```
src/
├── types.ts                  Block, Routine, Settings, DayLog
├── lib/
│   ├── time.ts               minutes-from-midnight helpers, date keys, formatting
│   ├── schedule.ts           current/next resolution, gaps, overlaps, validation, categories
│   ├── ics.ts                RFC 5545 generation: weekly RRULE events + VALARM
│   ├── templates.ts          starter routines
│   └── download.ts           blob download helper
├── store/
│   ├── AppStore.tsx          React context, mutations, debounced IndexedDB persistence
│   ├── db.ts                 IndexedDB schema (idb)
│   └── useNow.ts             ticking clock that resyncs on focus
├── components/               timeline editor, block sheet, countdown ring, tab bar, reminders
└── screens/                  Today, Plan, Stats, Settings
```

Design decisions worth knowing:

- Times are **integers (minutes from midnight)**, never `Date` objects in the model — this keeps the
  edge cases testable. Blocks cannot cross midnight.
- `scheduleState()` treats a block as current when `start <= now < end`, so a block hand-off at
  12:00 belongs to the block that starts at 12:00. Overlaps resolve to the block that started last.
- Persistence is debounced 250 ms and flushed on `visibilitychange`, so closing the tab doesn't lose
  the last tap.

## Limitations / next steps

- In-app notifications only fire while the app is running (platform limitation).
- No cross-device sync yet.
- A Web Push backend (VAPID + a per-minute scheduler) is the planned Phase 3: it would turn the
  calendar bridge into true push and enable check-in sync. The `store/` layer is the seam for it.
- Possible follow-ups: a dynamic calendar subscription feed (`webcal://`), focus mode, a "shift the
  rest of my day by 15 minutes" action, and editable templates.
