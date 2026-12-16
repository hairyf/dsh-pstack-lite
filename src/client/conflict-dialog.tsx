import type { ReactElement } from 'react'
import type { Snapshot } from '../types'
import type { PstackLiteTranslate } from './locales'
import type { PstackLiteApi } from './remote'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

interface ConflictModalProps {
  names: string[]
  error: string | null
  replacing: boolean
  t: PstackLiteTranslate
  onClose: () => void
  onReplace: () => void
}

function ConflictModal({ names, error, replacing, t, onClose, onReplace }: ConflictModalProps): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null)
  const propsRef = useRef({ busy: replacing, onClose })
  propsRef.current = { busy: replacing, onClose }

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = dialogRef.current
    const focusable = (): HTMLElement[] => {
      if (dialog === null)
        return []
      return Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
    }
    const initial = dialog?.querySelector<HTMLElement>('[data-modal-autofocus]') ?? focusable()[0] ?? dialog
    initial?.focus()
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (!propsRef.current.busy)
          propsRef.current.onClose()
        return
      }
      if (event.key !== 'Tab')
        return
      const items = focusable()
      if (items.length === 0) {
        event.preventDefault()
        dialog?.focus()
        return
      }
      const first = items[0]!
      const last = items[items.length - 1]!
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || active === dialog) {
          event.preventDefault()
          last.focus()
        }
      }
      else if (active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      previous?.focus?.()
    }
  }, [])

  const busy = replacing
  return createPortal((
    <div className="psl-modal-root" role="presentation">
      <div
        className="psl-modal-mask"
        aria-hidden="true"
        onClick={() => {
          if (!busy)
            onClose()
        }}
      />
      <div
        ref={dialogRef}
        className="psl-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="psl-conflict-title"
        aria-describedby="psl-conflict-description"
        tabIndex={-1}
      >
        <div className="psl-modal-header">
          <h2 id="psl-conflict-title" className="psl-modal-title">{t('dialog.title')}</h2>
          <button type="button" className="psl-modal-close" aria-label={t('dialog.close')} disabled={busy} onClick={onClose}>×</button>
        </div>
        <div className="psl-modal-body">
          <p id="psl-conflict-description">{t('dialog.description')}</p>
          <p>{t('dialog.question')}</p>
          <ul className="psl-modal-names" aria-label={t('dialog.conflictsLabel')}>
            {names.map(name => <li key={name}>{name}</li>)}
          </ul>
          {error !== null && <p className="psl-error" role="alert">{error}</p>}
        </div>
        <div className="psl-modal-footer">
          <button type="button" className="psl-button psl-button-primary" disabled={busy} data-modal-autofocus onClick={onReplace}>
            {replacing ? t('action.replacing') : t('action.replaceLocal')}
          </button>
        </div>
      </div>
    </div>
  ), document.body,
  )
}

interface PstackLiteConflictPromptProps {
  api: PstackLiteApi
  t: PstackLiteTranslate
}

export function PstackLiteConflictPrompt({ api, t }: PstackLiteConflictPromptProps): ReactElement | null {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [replacing, setReplacing] = useState(false)

  useEffect(() => {
    let alive = true
    api.state().then(
      (next) => {
        if (alive)
          setSnapshot(next)
      },
      () => {},
    )
    return () => {
      alive = false
    }
  }, [api])

  const close = useCallback((): void => {
    if (replacing)
      return
    setSnapshot(previous => previous === null ? previous : { ...previous, conflictsDismissed: true })
    void api.keepLocal().then(
      (next) => {
        setSnapshot(next)
      },
      (reason: unknown) => {
        setError(errorText(reason))
      },
    )
  }, [api, replacing])

  const replaceAll = useCallback((): void => {
    if (replacing)
      return
    setReplacing(true)
    setError(null)
    api.replaceAllLocal().then(
      (next) => {
        setSnapshot(next)
        setReplacing(false)
      },
      (reason: unknown) => {
        setError(errorText(reason))
        setReplacing(false)
      },
    )
  }, [api, replacing])

  if (snapshot === null || snapshot.conflicts.length === 0 || snapshot.conflictsDismissed)
    return null
  return (
    <ConflictModal
      names={snapshot.conflicts}
      error={error}
      replacing={replacing}
      t={t}
      onClose={close}
      onReplace={replaceAll}
    />
  )
}
