# Training Log

A small local training log app for tracking running and bodyweight exercises.

## Features

- Add daily entries for:
  - Running distance
  - Running time
  - Configured bodyweight exercise totals or sets
  - Optional notes
- Same-date entries are summarized into one daily row.
- Running pace is calculated automatically from distance and time.
- Weekly, monthly, yearly, previous-year, and all-time totals summarize all saved entries, including average pace.
- Personal bests show longest distance, fastest pace, and exercise bests by single set or daily total.
- Running line chart has metric and range toggles for distance or average pace by day, week, or month, plus average reference and moving-average lines.
- Running trend charts can include only periods with saved running data or fill empty periods as zero-distance gaps.
- Running trend chart tooltips show distance, pace, and moving-average values for the selected period.
- Summary chart view supports 7, 30, and 90 day ranges.
- Chart data can be viewed by day, week, or month.
- Distance and configured exercise metrics can be shown or hidden in the chart.
- Chart tooltips show all metric values for the selected day, week, or month.
- Edit and delete entries from the log table.
- Export the current saved entries as a JSON backup.
- Import a validated JSON backup or CSV export into existing saved entries.
- Automatic timestamped file backups are created before imports and deletes.
- Data is saved to a local JSON file.
- Light and dark themes with a manual theme switch.
- Exercise fields, totals, chart metrics, and log columns are generated from the `exerciseTypes` list in `src/trainingData.ts`.

## Data Storage

Entries are stored in:

```text
data/training-log.json
```

The saved file uses a versioned envelope:

```json
{
  "schemaVersion": 2,
  "entries": [
    {
      "id": "entry-1",
      "date": "2026-08-12",
      "notes": "Felt strong.",
      "exercises": {
        "pushUps": {
          "total": 70
        },
        "pullUps": {
          "sets": [5, 6, 7],
          "total": 18
        }
      }
    }
  ]
}
```

Legacy files that contain only an array of entries, schema version 1 files, and numeric exercise totals are still accepted and are rewritten in the current versioned format on the next save.

Bodyweight exercises are saved on each entry under an `exercises` object. A plain input such as `40` is stored as a total. A comma-separated input such as `5,6,7,8` is stored as set reps plus a precomputed total.

The Vite dev server exposes a small local API:

- `GET /api/entries` reads the JSON file
- `PUT /api/entries` validates, summarizes, and atomically writes the JSON file

This means the app is intended to run through the local dev server, not by opening `index.html` directly.

## Login Protection

Set `TRAINING_LOG_PASSWORD` before starting the server to require login and protect the JSON APIs:

```bash
TRAINING_LOG_PASSWORD='change-this-password' npm run start
```

Or put it in `.env`:

```text
TRAINING_LOG_PASSWORD=change-this-password
TRAINING_LOG_SECURE_COOKIE=true
TRAINING_LOG_TRUST_PROXY=true
```

When this variable is not set, authentication is disabled only for the Vite development server. The production server and Vite preview fail closed with `503` responses until a password is configured. Production APIs also reject non-HTTPS requests with `426` and always use `Secure` session cookies. Set `TRAINING_LOG_TRUST_PROXY=true` only when the app is behind a trusted reverse proxy that replaces `X-Forwarded-For` and sets `X-Forwarded-Proto`; this lets login throttling distinguish client addresses and lets the app verify that the browser used HTTPS. `TRAINING_LOG_SECURE_COOKIE=true` remains available when secure cookies are needed outside production mode.

Login failures are limited to five attempts per client address in a 15-minute window. Further attempts are blocked for 15 minutes. Login successes, failures, invalid requests, lockouts, and missing production configuration are written to standard output as structured JSON audit events; passwords and session tokens are never logged.

Sessions use a fixed 30-day lifetime in both the browser cookie and the server-side store. Logout revokes the current session immediately. The process keeps at most 100 active sessions and 1,000 client login-attempt records; expired records are removed and the oldest records are evicted at capacity.

Training data, settings, temporary files, and backups are restricted to the server account (`0700` directories and `0600` files). Existing storage permissions are corrected whenever the server starts. Timestamped backups are retained for 90 days with a maximum of 50 files by default; override these positive-integer limits with `TRAINING_LOG_BACKUP_MAX_AGE_DAYS` and `TRAINING_LOG_BACKUP_MAX_COUNT`.

Production CORS access is disabled unless the browser origin is listed explicitly:

```text
TRAINING_LOG_ALLOWED_ORIGINS=https://app.example.com
TRAINING_LOG_ALLOW_CROSS_SITE_COOKIES=true
```

`TRAINING_LOG_ALLOW_CROSS_SITE_COOKIES` changes authenticated cookies to `SameSite=None; Secure` and should only be enabled when the UI genuinely runs on another site. Loopback origins are accepted automatically only by the Vite development server. Authenticated state-changing requests use a session-bound CSRF token automatically supplied by the app.

The production reverse proxy must terminate HTTPS, replace client-supplied `X-Forwarded-For` and `X-Forwarded-Proto` headers, and forward `X-Forwarded-Proto: https`. Do not enable `TRAINING_LOG_TRUST_PROXY` when the Node server is directly reachable by untrusted clients.

Production responses include a restrictive Content Security Policy, clickjacking and MIME-sniffing protections, a no-referrer policy, disabled camera/location/microphone permissions, and `no-store` caching for APIs. HSTS is sent only when direct TLS or the trusted proxy confirms HTTPS. Unexpected `Host` headers are rejected.

Request and stored-data limits protect the file-backed APIs from excessive memory, CPU, and disk use:

- login bodies: 4 KiB
- backup create, restore, and delete commands: 8 KiB
- settings files: 256 KiB
- training logs, backups, and browser imports: 2 MiB
- training logs: 10,000 entries, 10,000 characters per note, 100 exercises per entry, and 100 sets per exercise
- settings: 100 exercise types with keys and labels up to 100 characters

Oversized HTTP payloads and stored files return `413 Payload Too Large`. Browser imports are rejected before their contents are read.

## Deployment

Deploy the current branch to `training.kuvaja.ee` with:

```bash
npm run deploy
```

The deploy script builds locally, pushes the current branch to `origin`, then uploads the current committed source over SSH to:

```text
~/domeenid/www.kuvaja.ee/training
```

In the Zone PM2 form, use:

```text
Application name: training
Script or PM2 JSON: domeenid/www.kuvaja.ee/training/pm2.json
```

The PM2 JSON runs the compiled production server from `.server-dist/server.js`. The server loads `.env`, respects the server-provided `PORT` when available, serves `dist/`, and handles the JSON APIs directly.

The production server requires `TRAINING_LOG_TRUST_PROXY=true` and binds to `127.0.0.1` by default so only a same-host reverse proxy can reach the Node port. It refuses non-loopback `HOST` values unless `TRAINING_LOG_ALLOW_PUBLIC_BIND=true` is explicitly set; that override requires a firewall or private container network that prevents direct client access. Add any deployment hostnames beyond `training.kuvaja.ee` to the comma-separated `TRAINING_LOG_ALLOWED_HOSTS` value.

The server does not need GitHub SSH access. Deployment is sent from your local checkout over `ssh kuvaja`, and preserves `.env`, `data/`, and `node_modules/` on the server.

Configuration defaults:

```text
DEPLOY_REMOTE=origin
DEPLOY_HOST=kuvaja
DEPLOY_PATH=$HOME/domeenid/www.kuvaja.ee/training
```

Optional controls:

```text
DEPLOY_BRANCH=main
DEPLOY_SKIP_PUSH=true
DEPLOY_ALLOW_DIRTY=true
DEPLOY_RESTART_COMMAND='pm2 restart training'
```

## Backups

Use the `Export JSON` button in Settings > Data to download the current entries as a backup file named like:

```text
training-log-backup-20260813.json
```

The app also creates automatic local backups before confirmed imports and deletes. These are saved next to the data file in:

```text
data/backups/
```

Automatic backup files are named like:

```text
training-log-20260813153045999-import.json
training-log-20260813153045999-delete.json
```

Use `Import` to select a JSON backup or CSV file. The app validates the file and shows a preview before saving:

- `add`: new date that will be added
- `merge`: same date with different values that will be summarized into the existing daily row
- `skip`: exact duplicate that will not be imported

A valid JSON import can be either a versioned object with `schemaVersion: 2` and `entries`, a schema version 1 object, or a legacy array of entries. Each entry must have:

- `id`: non-empty string
- `date`: `YYYY-MM-DD`
- optional `running.distanceKm`: positive number
- optional `running.time`: `mm:ss` or `h:mm:ss`
- optional `exercises`: object of whole-number totals or `{ total, sets }` values
- optional `notes`: text

A CSV import can be exported from Excel as CSV UTF-8. Supported headers:

- `date` in `2.01.2025` or `2025-01-02` format
- `run km`, `run distance`, or `distance`
- `time` or `run time`
- configured exercise labels such as `push-ups`, `crunches`, `pull-ups`
- optional `notes`

CSV rows with only a date and no training values are skipped.
CSV rows with running distance but no time are imported as distance-only runs.

## Development

Install dependencies:

```sh
npm install
```

Start the app:

```sh
npm run dev
```

Build for production:

```sh
npm run build
```

Start the built production server:

```sh
npm run start
```

Run tests:

```sh
npm test
```

Run lint:

```sh
npm run lint
```

Capture light/dark desktop and mobile regression screenshots:

```sh
npm run screenshots
```

Screenshots are written to:

```text
tests/regression-screenshots/
```

## Time Format

Running time supports:

- `mm:ss`
- `h:mm:ss`

Examples:

- `15:00`
- `1:05:30`

## Project Structure

- `src/App.tsx`: app state, calculations, and top-level UI orchestration
- `src/appTypes.ts`: shared UI/app types for forms, themes, chart controls, totals, save state, and import previews
- `src/components/`: focused UI sections for the header, entry form, summaries, charts, log table, and modals
- `src/hooks/`: focused hooks for entry persistence, add/edit forms, modal focus/state, and delete undo
- `src/chartData.ts`: summary chart and running trend data builders
- `src/formatters.ts`: shared display formatting for dates, pace, stats, chart values, and set tooltips
- `src/goals.ts`: configured goal thresholds and goal-match helpers
- `src/trainingData.ts`: shared entry types, validation, CSV parsing, and normalization
- `src/useImportExport.ts`: import/export UI flow, file parsing, preview counts, and backup download handling
- `src/styles/`: focused app styles for layout, forms, controls, summaries, charts, tables, modals, toasts, and responsive rules
- `scripts/capture-regression-screenshots.js`: local Chrome/Chromium screenshot capture script
- `tests/App.component.test.tsx`: jsdom component tests for add, edit, delete, undo, import, and export flows
- `tests/componentTestSetup.ts`: jsdom setup for component tests
- `trainingLogFileApi.ts`: local JSON file API middleware
- `tests/trainingData.test.ts`: shared data helper tests
- `tests/trainingLogFileApi.test.ts`: API middleware tests
- `tests/regression-screenshots/`: light/dark desktop and mobile visual regression baselines
- `src/App.css`: app style imports
- `src/index.css`: theme tokens and global styling
- `vite.config.ts`: Vite setup and middleware registration
- `tsconfig.test.json`: TypeScript config for Node tests
- `data/training-log.json`: saved training entries
