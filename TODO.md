# TODO

## Product

- Add a date-range filter for the log table so historical imports stay easy to browse.
- Add search/filter support for notes and exercise types.
- Add a small entry template or repeat-last-entry action for common workouts.
- Add optional bodyweight or effort/RPE fields if progress tracking needs more context.

## Charts

- Add chart export as PNG or CSV for reports.

## Accessibility

- Add screen-reader summaries for both charts.

## Technical

- Split large `App.tsx` sections into focused components once the UI stabilizes.
- Add regression screenshots for light and dark themes at desktop and mobile widths.
- Add atomic file writes for `data/training-log.json` to reduce risk of partial writes.
- Consider a small backend if this needs multi-device access.
