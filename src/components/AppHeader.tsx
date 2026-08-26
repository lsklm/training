import type { ChangeEvent, MutableRefObject } from 'react'
import type { Theme } from '../appTypes.js'

type AppHeaderProps = {
  entryCount: number
  theme: Theme
  importInputRef: MutableRefObject<HTMLInputElement | null>
  importEntries: (event: ChangeEvent<HTMLInputElement>) => void
  exportEntries: () => void
  setTheme: (theme: Theme) => void
  openAdmin: () => void
}

export function AppHeader({
  entryCount,
  theme,
  importInputRef,
  importEntries,
  exportEntries,
  setTheme,
  openAdmin,
}: AppHeaderProps) {
  return (
    <header className="page-heading">
      <h1>Training Log</h1>

      <div className="heading-actions">
        <p>
          {entryCount} saved {entryCount === 1 ? 'entry' : 'entries'}
        </p>

        <button
          type="button"
          className="import-button"
          onClick={() => importInputRef.current?.click()}
        >
          Import
        </button>

        <input
          ref={importInputRef}
          className="visually-hidden"
          type="file"
          accept="application/json,text/csv,text/tab-separated-values,text/plain,.json,.csv,.tsv,.txt"
          onChange={importEntries}
        />

        <button
          type="button"
          className="export-button"
          onClick={exportEntries}
          disabled={entryCount === 0}
        >
          Export JSON
        </button>

        <button
          type="button"
          className="admin-button icon-button"
          aria-label="Open settings"
          title="Settings"
          onClick={openAdmin}
        >
          <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
            <path d="M12 15.5A3.5 3.5 0 1 0 12 8a3.5 3.5 0 0 0 0 7.5Z" />
            <path d="m19.4 15 .2 2.2-2 1.2-1.9-1a7.8 7.8 0 0 1-1.7 1l-.3 2.1h-3.4l-.3-2.1a7.8 7.8 0 0 1-1.7-1l-1.9 1-2-1.2.2-2.2a7.4 7.4 0 0 1-.9-1.5L2 12l1.7-1.5c.2-.5.5-1 .9-1.5l-.2-2.2 2-1.2 1.9 1a7.8 7.8 0 0 1 1.7-1l.3-2.1h3.4l.3 2.1a7.8 7.8 0 0 1 1.7 1l1.9-1 2 1.2-.2 2.2c.4.5.7 1 .9 1.5L22 12l-1.7 1.5c-.2.5-.5 1-.9 1.5Z" />
          </svg>
        </button>

        <div className="theme-switch" aria-label="Theme">
          <button
            type="button"
            aria-label="Use light theme"
            aria-pressed={theme === 'light'}
            className={theme === 'light' ? 'active' : ''}
            title="Light theme"
            onClick={() => setTheme('light')}
          >
            <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
              <path d="M12 4V2" />
              <path d="M12 22v-2" />
              <path d="m4.9 4.9 1.4 1.4" />
              <path d="m17.7 17.7 1.4 1.4" />
              <path d="M4 12H2" />
              <path d="M22 12h-2" />
              <path d="m4.9 19.1 1.4-1.4" />
              <path d="m17.7 6.3 1.4-1.4" />
              <circle cx="12" cy="12" r="4" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Use dark theme"
            aria-pressed={theme === 'dark'}
            className={theme === 'dark' ? 'active' : ''}
            title="Dark theme"
            onClick={() => setTheme('dark')}
          >
            <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
              <path d="M20.9 13.5A8 8 0 0 1 10.5 3.1a7 7 0 1 0 10.4 10.4Z" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  )
}
