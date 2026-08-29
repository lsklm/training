import { useState } from 'react'

type LoginScreenProps = {
  error: string
  login: (password: string) => Promise<void>
}

export function LoginScreen({ error, login }: LoginScreenProps) {
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <h1 id="login-title">Training Log</h1>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            setSubmitting(true)
            void login(password).finally(() => setSubmitting(false))
          }}
        >
          <label>
            <span>Password</span>
            <input
              autoComplete="current-password"
              autoFocus
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={submitting || password.length === 0}>
            {submitting ? 'Signing in' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}
