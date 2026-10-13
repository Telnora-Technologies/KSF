import { useSyncExternalStore } from 'react'

// Tiny event helpers so the tutor does not need to know about the screens.

const refreshListeners = new Set<() => void>()

// A screen calls this when something happened that the tutor may be waiting for
// (for example the Assistant just replied). The tutor then asks the server what step it is on.
export const emitTutorRefresh = () => {
  refreshListeners.forEach((l) => {
    try {
      l()
    } catch {
      // ignore
    }
  })
}
export const onTutorRefresh = (l: () => void) => {
  refreshListeners.add(l)
  return () => {
    refreshListeners.delete(l)
  }
}

// Pop-ups (the side menu, the change-password form...) are drawn above everything, even the tutor.
// While one is open, a second copy of the tutor is drawn inside it and the main one steps aside.
let modalCount = 0
const modalListeners = new Set<() => void>()
export const pushTutorModal = () => {
  modalCount += 1
  modalListeners.forEach((l) => l())
  return () => {
    modalCount = Math.max(0, modalCount - 1)
    modalListeners.forEach((l) => l())
  }
}
const subscribeModal = (l: () => void) => {
  modalListeners.add(l)
  return () => {
    modalListeners.delete(l)
  }
}
export const useTutorModalOpen = () => useSyncExternalStore(subscribeModal, () => modalCount > 0, () => false)
