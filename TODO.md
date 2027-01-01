# TODO

Items are ordered roughly by expected impact within each section.

## Usability

- [ ] Add a **Repeat last workout** action that pre-fills the entry form from the latest matching day while leaving the date and values editable.
- [ ] Save unfinished entry forms as local drafts and restore them after refresh, navigation, session expiry, or a failed save; clear the draft only after a confirmed save or explicit discard.
- [ ] Add reusable workout templates for common exercise combinations, including a fast way to create a template from an existing entry.
- [ ] Improve import conflict handling so users can choose add, merge, replace, or skip per row and review the exact resulting values before committing.
- [ ] Add multi-select and bulk actions to export selected entries or delete them with one confirmation and one restorable backup.
- [ ] Add saved filter presets and a clear, always-visible summary of active date, search, exercise, and goal filters.
- [ ] Add optional exercise units and display preferences, including kilograms/pounds and kilometers/miles, without changing stored canonical values.

## UI/UX

- [ ] Rework the mobile log into a compact, scannable layout with sticky filter/sort controls and direct edit actions; avoid forcing users through a wide desktop table.
- [ ] Show validation beside the relevant input as the user types, preserve invalid values for correction, and move focus to the first invalid field on submit.
- [ ] Standardize loading, empty, saving, success, and failure states across entries, settings, imports, and backups; prevent duplicate submissions while requests are pending.
- [ ] Add an unsaved-changes guard to entry, edit, settings, and import flows when closing a modal, navigating away, or losing authentication.
- [ ] Make charts fully usable with touch and keyboard input, provide accessible text summaries, and keep tooltips visible within small viewports.
- [ ] Run a focused accessibility pass covering heading order, landmarks, dialog semantics, focus restoration, screen-reader announcements, contrast, target sizes, and reduced-motion behavior.
- [ ] Consolidate repeated controls, modal layouts, status messages, spacing, and responsive breakpoints into a small documented UI component and token system.

## Security

- [ ] Replace the shared plaintext environment password with a slow password hash or a managed identity provider/passkey flow; provide a safe credential rotation procedure.
- [ ] Move login throttling and session revocation to durable storage before running multiple processes or replicas so restarts and load balancing cannot bypass controls.
- [ ] Narrow CSP `connect-src` to configured API origins and remove `unsafe-inline` from production styles by replacing inline style attributes or applying CSP nonces/hashes.
- [ ] Add audit-log retention, rotation, access controls, and alerting for repeated lockouts, invalid hosts, insecure transport attempts, and storage failures.
- [ ] Encrypt sensitive backups at rest or document and verify equivalent volume-level encryption; keep encryption keys outside the application directory and backups.
- [ ] Add automated dependency, secret, and static-analysis checks to CI, with a defined process for reviewing and upgrading vulnerable packages.
- [ ] Add a deployed security smoke test that verifies HTTPS redirects, HSTS and CSP headers, allowed hosts/origins, secure cookies, and that the Node port is unreachable externally.

## Technical and Reliability

- [ ] Prevent lost updates from multiple tabs or devices with revisions or ETags and reject writes based on stale data with a recoverable conflict flow.
- [ ] Detect corrupt or unreadable data at startup, report a clear readiness failure, and offer an explicit recovery path from the newest valid backup without overwriting evidence.
- [ ] Add end-to-end tests for login, entry creation/edit/delete/undo, import preview, backup restore, session expiry, and mobile navigation against a running server.
- [ ] Add production observability for request failures, write/backup latency, disk space, backup pruning, login lockouts, and readiness without logging health data.
- [ ] Paginate or virtualize the log and avoid recalculating every summary/chart on each edit so the documented 10,000-entry limit remains responsive.
- [ ] Centralize API error shapes and client error handling so validation, authentication, conflicts, size limits, and storage failures produce consistent actionable states.
- [ ] Consider a transactional database and explicit schema migrations when multi-device sync, multiple users, richer querying, or concurrent writes become requirements.
