import type { ChangeEvent, MutableRefObject } from 'react'

type AppHeaderProps = {
  entryCount: number
  importInputRef: MutableRefObject<HTMLInputElement | null>
  importEntries: (event: ChangeEvent<HTMLInputElement>) => void
  exportEntries: () => void
  openAdmin: () => void
}

export function AppHeader({
  entryCount,
  importInputRef,
  importEntries,
  exportEntries,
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
      </div>
    </header>
  )
}
