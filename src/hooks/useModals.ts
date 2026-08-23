import { useCallback, useMemo, useRef, useState } from 'react'
import { useModalFocus } from './useModalFocus.js'

export function useModals({
  adminOpen,
  closeAdmin,
  graphOpen,
  closeGraph,
  importOpen,
  closeImport,
}: {
  adminOpen: boolean
  closeAdmin: () => void
  graphOpen: boolean
  closeGraph: () => void
  importOpen: boolean
  closeImport: () => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null)
  const editModalRef = useRef<HTMLElement | null>(null)
  const editDateInputRef = useRef<HTMLInputElement | null>(null)
  const deleteModalRef = useRef<HTMLElement | null>(null)
  const deleteCancelButtonRef = useRef<HTMLButtonElement | null>(null)
  const importModalRef = useRef<HTMLElement | null>(null)
  const importCancelButtonRef = useRef<HTMLButtonElement | null>(null)
  const adminModalRef = useRef<HTMLElement | null>(null)
  const adminCloseButtonRef = useRef<HTMLButtonElement | null>(null)
  const graphModalRef = useRef<HTMLElement | null>(null)
  const graphCloseButtonRef = useRef<HTMLButtonElement | null>(null)

  const closeEdit = useCallback(() => {
    setEditingId(null)
  }, [])

  const closeDelete = useCallback(() => {
    setDeleteEntryId(null)
  }, [])

  const modalFocusTargets = useMemo(
    () => [
      {
        isOpen: editingId !== null,
        modalRef: editModalRef,
        initialFocusRef: editDateInputRef,
        onClose: closeEdit,
      },
      {
        isOpen: deleteEntryId !== null,
        modalRef: deleteModalRef,
        initialFocusRef: deleteCancelButtonRef,
        onClose: closeDelete,
      },
      {
        isOpen: adminOpen,
        modalRef: adminModalRef,
        initialFocusRef: adminCloseButtonRef,
        onClose: closeAdmin,
      },
      {
        isOpen: graphOpen,
        modalRef: graphModalRef,
        initialFocusRef: graphCloseButtonRef,
        onClose: closeGraph,
      },
      {
        isOpen: importOpen,
        modalRef: importModalRef,
        initialFocusRef: importCancelButtonRef,
        onClose: closeImport,
      },
    ],
    [
      adminOpen,
      closeAdmin,
      closeDelete,
      closeEdit,
      closeGraph,
      closeImport,
      deleteEntryId,
      editingId,
      graphOpen,
      importOpen,
    ],
  )
  const { captureModalOpener } = useModalFocus(modalFocusTargets)

  const openEdit = (id: string) => {
    captureModalOpener()
    setEditingId(id)
  }

  const openDelete = (id: string) => {
    captureModalOpener()
    setDeleteEntryId(id)
  }

  const openAdmin = () => {
    captureModalOpener()
  }

  const openGraph = () => {
    captureModalOpener()
  }

  return {
    editingId,
    deleteEntryId,
    editModalRef,
    editDateInputRef,
    deleteModalRef,
    deleteCancelButtonRef,
    importModalRef,
    importCancelButtonRef,
    adminModalRef,
    adminCloseButtonRef,
    graphModalRef,
    graphCloseButtonRef,
    openAdmin,
    openGraph,
    openEdit,
    openDelete,
    closeEdit,
    closeDelete,
  }
}
