import { useEffect, useRef } from 'react'
import type { MutableRefObject } from 'react'

type ModalFocusTarget = {
  isOpen: boolean
  modalRef: MutableRefObject<HTMLElement | null>
  initialFocusRef?: MutableRefObject<HTMLElement | null>
  onClose: () => void
}

const getFocusableElements = (container: HTMLElement) =>
  Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter(
    (element) =>
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true',
  )

export function useModalFocus(modalFocusTargets: ModalFocusTarget[]) {
  const modalOpenerRef = useRef<HTMLElement | null>(null)
  const activeModalIndex = modalFocusTargets.findIndex(
    (modalFocusTarget) => modalFocusTarget.isOpen,
  )
  const activeModalTarget =
    activeModalIndex >= 0 ? modalFocusTargets[activeModalIndex] : null
  const hasOpenModal = activeModalIndex >= 0

  const captureModalOpener = () => {
    modalOpenerRef.current = document.activeElement as HTMLElement | null
  }

  useEffect(() => {
    if (!activeModalTarget) {
      return
    }

    activeModalTarget.initialFocusRef?.current?.focus()
  }, [
    activeModalIndex,
    activeModalTarget,
  ])

  useEffect(() => {
    const activeModal = activeModalTarget?.modalRef.current

    if (!activeModal) {
      return undefined
    }

    const handleModalKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        activeModalTarget.onClose()
        return
      }

      if (event.key !== 'Tab') {
        return
      }

      const focusableElements = getFocusableElements(activeModal)
      const firstElement = focusableElements[0]
      const lastElement = focusableElements.at(-1)

      if (!firstElement || !lastElement) {
        event.preventDefault()
        activeModal.focus()
        return
      }

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault()
        lastElement.focus()
      }

      if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault()
        firstElement.focus()
      }
    }

    window.addEventListener('keydown', handleModalKeyDown)
    return () => window.removeEventListener('keydown', handleModalKeyDown)
  }, [activeModalIndex, activeModalTarget])

  useEffect(() => {
    if (hasOpenModal) {
      return
    }

    modalOpenerRef.current?.focus()
    modalOpenerRef.current = null
  }, [hasOpenModal])

  return { captureModalOpener }
}
