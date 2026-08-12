# Training Log

A small local training log app for tracking running and bodyweight exercises.

## Features

- Add daily entries for:
  - Running distance
  - Running time
  - Push-ups
  - Crunches
  - Pull-ups
- Same-date entries are summarized into one daily row.
- Running pace is calculated automatically from distance and time.
- Last 30 days chart shows distance and repetition totals.
- Edit and delete entries from the log table.
- Data is saved to a local JSON file.
- Light and dark themes with a manual theme switch.

## Data Storage

Entries are stored in:

```text
data/training-log.json
```

The Vite dev server exposes a small local API:

- `GET /api/entries` reads the JSON file
- `PUT /api/entries` writes the JSON file

This means the app is intended to run through the local dev server, not by opening `index.html` directly.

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
- `src/App.css`: component styling
- `src/index.css`: theme variables and global styling
- `vite.config.ts`: local JSON file API middleware
- `data/training-log.json`: saved training entries
