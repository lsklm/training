# Repository Guidelines

## Project Structure & Module Organization

This is a Vite React/TypeScript training log app. Application code lives in `src/`, with the main shell in `src/App.tsx`, focused UI components in `src/components/`, reusable hooks in `src/hooks/`, shared types in `src/appTypes.ts`, and data/chart helpers in files such as `src/trainingData.ts` and `src/chartData.ts`. CSS is split by concern under `src/styles/`, with `src/App.css` acting as the stylesheet import manifest and `src/index.css` holding global theme tokens.

Tests live in `tests/`. Regression screenshots are stored in `tests/regression-screenshots/`. Local persisted data is in `data/training-log.json`, with automatic backups under `data/backups/`. The Vite middleware file API is implemented in `trainingLogFileApi.ts`.

## Build, Test, and Development Commands

- `npm run dev`: start the Vite development server.
- `npm test`: compile test TypeScript and run Node test files from `.test-dist/`.
- `npm run build`: run TypeScript project build and create the Vite production build.
- `npm run lint`: run ESLint across the repository.
- `npm run screenshots`: capture light/dark desktop/mobile regression screenshots.
- `npm run preview`: serve the production build locally.

## Coding Style & Naming Conventions

Use TypeScript and React function components. Keep components and hooks focused: component files use `PascalCase.tsx`, hooks use `useName.ts`, and helpers use descriptive `camelCase.ts` module names. Prefer explicit types from `src/appTypes.ts` for shared UI state and data contracts. Follow the existing two-space indentation and avoid broad refactors when a targeted change is enough.

CSS should stay in the relevant file under `src/styles/`; add new theme values as CSS variables in `src/index.css` when they are reused.

## Testing Guidelines

Use the built-in Node test runner, Testing Library, and jsdom. Name test files `*.test.ts` or `*.test.tsx` under `tests/`. Add focused tests for data parsing, validation, API writes, and user flows when behavior changes. Run `npm test` before handing off code. Run `npm run screenshots` only when explicitly requested.

## Commit & Pull Request Guidelines

Recent commits use short imperative summaries such as `Add sets feature`, `Refactor`, and `Update documentation`. Keep commit messages concise and action-oriented.

Pull requests should include a clear description, the user-visible behavior changed, tests run, and screenshots for visual changes. Note any data migration or `data/training-log.json` format changes explicitly.

## Data & Safety Notes

Do not hand-edit `data/training-log.json` unless the change is intentional and validated. Preserve backup behavior before import and delete operations. Avoid committing generated build folders such as `dist/` or `.test-dist/`.
