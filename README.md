# Training Log

A small local training log app for tracking running and bodyweight exercises.

## Features

- Add daily entries for:
  - Running distance
  - Running time
  - Configured bodyweight exercise counts
  - Optional notes
- Same-date entries are summarized into one daily row.
- Running pace is calculated automatically from distance and time.
- Weekly, monthly, and all-time totals summarize all saved entries, including average pace.
- Personal bests show longest distance, fastest pace, and highest daily exercise totals.
- Running line chart has metric and range toggles for distance or average pace by day, week, or month, plus an average reference line.
- Running trend charts include only periods with saved running data.
- Summary chart view supports 7, 30, and 90 day ranges.
- Chart data can be viewed by day, week, or month.
- Distance and configured exercise metrics can be shown or hidden in the chart.
- Chart tooltips show all metric values for the selected day, week, or month.
- Edit and delete entries from the log table.
- Export the current saved entries as a JSON backup.
- Import a validated JSON backup or CSV export into existing saved entries.
- Data is saved to a local JSON file.
- Light and dark themes with a manual theme switch.
- Exercise fields, totals, chart metrics, and log columns are generated from the `exerciseTypes` list in `src/trainingData.ts`.

## Data Storage

Entries are stored in:

```text
data/training-log.json
```

Bodyweight exercise counts are saved on each entry under an `exercises` object:

```json
{
  "date": "2026-08-12",
  "notes": "Felt strong.",
  "exercises": {
    "pushUps": 70,
    "crunches": 50
  }
}
```

The Vite dev server exposes a small local API:

- `GET /api/entries` reads the JSON file
- `PUT /api/entries` validates, summarizes, and writes the JSON file

This means the app is intended to run through the local dev server, not by opening `index.html` directly.

## Backups

Use the `Export JSON` button in the page header to download the current entries as a backup file named like:

```text
training-log-backup-20260813.json
```

Use `Import` to select a JSON backup or CSV file. The app validates the file before adding it to existing entries. Imported rows with matching dates are summarized into the existing daily row.

A valid JSON import must be an array of entries with:

- `id`: non-empty string
- `date`: `YYYY-MM-DD`
- optional `running.distanceKm`: positive number
- optional `running.time`: `mm:ss` or `h:mm:ss`
- optional `exercises`: object of whole-number counts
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

Run tests:

```sh
npm test
```

Run lint:

```sh
npm run lint
```

## Time Format

Running time supports:

- `mm:ss`
- `h:mm:ss`

Examples:

- `15:00`
- `1:05:30`

## Project Structure

- `src/App.tsx`: app logic, forms, table, chart, modals
- `src/trainingData.ts`: shared entry types, validation, CSV parsing, and normalization
- `trainingLogFileApi.ts`: local JSON file API middleware
- `tests/trainingData.test.ts`: shared data helper tests
- `tests/trainingLogFileApi.test.ts`: API middleware tests
- `src/App.css`: component styling
- `src/index.css`: theme variables and global styling
- `vite.config.ts`: Vite setup and middleware registration
- `tsconfig.test.json`: TypeScript config for Node tests
- `data/training-log.json`: saved training entries
