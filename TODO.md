# TODO

## Technical

- Consider richer backend storage if this needs multi-device sync or multiple users.

## Security

- [x] Fail closed when `TRAINING_LOG_PASSWORD` is missing in production. Authentication is currently disabled when the variable is unset, so a deployment misconfiguration exposes all entries, settings, and backups.
- [x] Add login rate limiting and audit logging. `/api/auth/login` has no throttling, lockout, or attempt logging, which leaves the password vulnerable to online brute-force attacks.
- [x] Add CSRF protection for state-changing API requests. Remote login enables `SameSite=None` cookies and the API accepts credentialed cross-origin requests; a permitted or compromised origin could trigger imports, restores, deletes, clears, or settings changes without a CSRF token.
- [x] Tighten CORS configuration. Any `localhost`, `127.0.0.1`, or `[::1]` origin is currently allowed by default, so a malicious local web app can make credentialed requests to a remote deployment after login. Require an explicit production allowlist and avoid enabling cross-site cookies unless needed.
- [ ] Enforce HTTPS for production authentication. Passwords are sent in the login request and cookies are only marked `Secure` based on configuration or cross-origin detection; an HTTP deployment can expose credentials and sessions in transit.
- [ ] Add request body and data-size limits. Authentication, entries, settings, and backup handlers buffer complete request bodies, and validation has no practical limits on notes, entries, exercise keys, or array sizes, allowing memory/CPU/disk exhaustion.
- [ ] Expire sessions server-side and bound the session store. Tokens remain in the process-wide `Set` until logout or restart even though the cookie has a 30-day lifetime; add expiry, rotation/revocation strategy, and cleanup to reduce stolen-session and memory risks.
- [ ] Harden file storage permissions and backup retention. `data/` and `data/backups/` contain sensitive health data; create files/directories with owner-only permissions, keep them outside any web-served path, and define retention/cleanup so backups do not accumulate indefinitely.
- [ ] Add security response headers and deployment checks. The server should set at least `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, and an HSTS policy when HTTPS is guaranteed, and verify that the reverse proxy does not expose the Node port directly.
