# TODO

## Technical

- Consider richer backend storage if this needs multi-device sync or multiple users.

## Security

- [x] Fail closed when `TRAINING_LOG_PASSWORD` is missing in production. Authentication is currently disabled when the variable is unset, so a deployment misconfiguration exposes all entries, settings, and backups.
- [x] Add login rate limiting and audit logging. `/api/auth/login` has no throttling, lockout, or attempt logging, which leaves the password vulnerable to online brute-force attacks.
- [x] Add CSRF protection for state-changing API requests. Remote login enables `SameSite=None` cookies and the API accepts credentialed cross-origin requests; a permitted or compromised origin could trigger imports, restores, deletes, clears, or settings changes without a CSRF token.
- [x] Tighten CORS configuration. Any `localhost`, `127.0.0.1`, or `[::1]` origin is currently allowed by default, so a malicious local web app can make credentialed requests to a remote deployment after login. Require an explicit production allowlist and avoid enabling cross-site cookies unless needed.
- [x] Enforce HTTPS for production authentication. Passwords are sent in the login request and cookies are only marked `Secure` based on configuration or cross-origin detection; an HTTP deployment can expose credentials and sessions in transit.
- [x] Add request body and data-size limits. Authentication, entries, settings, and backup handlers buffer complete request bodies, and validation has no practical limits on notes, entries, exercise keys, or array sizes, allowing memory/CPU/disk exhaustion.
- [x] Expire sessions server-side and bound authentication state. Session tokens now expire with their 30-day cookie, logout revokes them, and both sessions and login-attempt records have fixed capacity and stale-record cleanup.
- [x] Harden file storage permissions and backup retention. Data and backup directories now use owner-only permissions, existing files are corrected at startup, atomic writes preserve private modes, and recognized backups are pruned by age and count.
- [x] Add security response headers and deployment checks. All responses now receive CSP, content-type, referrer, framing, and permissions protections; verified HTTPS responses receive HSTS, production rejects unexpected hosts, and startup requires trusted proxy headers plus a private bind unless explicitly overridden.
