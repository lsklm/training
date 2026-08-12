# TODO

## Data

- Add backup/export support for `data/training-log.json`.
- Add import support with validation before replacing existing entries.
- Show a visible save/error state when writing the JSON file fails.

## Training Metrics

- Add weekly and monthly totals.
- Add personal bests for distance, pace, and repetition counts.
- Add optional notes per day.
- Add support for more exercise types without changing the table manually.

## Chart

- Add controls for 7, 30, and 90 day ranges.
- Add tooltips that show all metric values for a selected day.
- Add an option to hide/show individual chart metrics.

## UX

- Improve keyboard focus management in edit and delete modals.
- Focus the first field when opening the edit modal.
- Add undo after delete.
- Add empty states for chart and table that explain where saved data appears.

## Technical

- Move API/data validation into shared helpers.
- Add tests for date summarizing, duration parsing, and pace calculation.
- Consider a small backend if this needs multi-device access.
