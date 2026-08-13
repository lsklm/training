# TODO

## Product

- Add a date-range filter for the log table so historical imports stay easy to browse.
- Add search/filter support for notes and exercise types.
- Add a small entry template or repeat-last-entry action for common workouts.
- Add optional bodyweight or effort/RPE fields if progress tracking needs more context.

## Charts

- Add hover/focus tooltips to the running trend line chart.
- Add an option to include empty periods in running trend charts as zero-distance gaps.
- Add moving averages for running distance and pace to reduce noisy day/week views.
- Add chart export as PNG or CSV for reports.

## Data

- Add duplicate detection during import before merging entries.
- Add an import preview step showing rows to add, skip, or merge.
- Add automatic timestamped backups before import and delete operations.
- Add schema versioning for `data/training-log.json` before changing the stored format again.

## Accessibility

- Add keyboard navigation and visible focus states for chart metric toggles and chart hit areas.
- Add screen-reader summaries for both charts.
- Respect reduced-motion preferences for smooth scrolling and hover transitions.

## Technical

- Add component tests for add, edit, delete, undo, import, and export flows.
- Split large `App.tsx` sections into focused components once the UI stabilizes.
- Add regression screenshots for light and dark themes at desktop and mobile widths.
- Add atomic file writes for `data/training-log.json` to reduce risk of partial writes.
- Consider a small backend if this needs multi-device access.
