import { useState } from 'react'

type LoginScreenProps = {
  apiBaseUrl: string
  error: string
  login: (password: string, apiBaseUrl?: string) => Promise<void>
  saveApiBaseUrl: (
    apiBaseUrl: string,
    options?: { checkSession?: boolean },
  ) => string
}

export function LoginScreen({
  apiBaseUrl,
  error,
  login,
  saveApiBaseUrl,
}: LoginScreenProps) {
  const [draftApiBaseUrl, setDraftApiBaseUrl] = useState(apiBaseUrl)
  const [apiBaseUrlError, setApiBaseUrlError] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <h1 id="login-title">Training Log</h1>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            let nextApiBaseUrl: string

            try {
              nextApiBaseUrl = saveApiBaseUrl(draftApiBaseUrl, {
                checkSession: false,
              })
              setApiBaseUrlError('')
            } catch (apiError) {
              setApiBaseUrlError(
                apiError instanceof Error
                  ? apiError.message
                  : 'API address is invalid.',
              )
              return
            }

            setSubmitting(true)
            void login(password, nextApiBaseUrl).finally(() => setSubmitting(false))
          }}
        >
          <label>
            <span>API address</span>
            <input
              inputMode="url"
              placeholder="Leave blank for local API"
              type="text"
              value={draftApiBaseUrl}
              onChange={(event) => {
                setDraftApiBaseUrl(event.target.value)
                setApiBaseUrlError('')
              }}
            />
          </label>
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
          {(apiBaseUrlError || error) && (
            <p role="alert">{apiBaseUrlError || error}</p>
          )}
          <button type="submit" disabled={submitting || password.length === 0}>
            {submitting ? 'Signing in' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}
