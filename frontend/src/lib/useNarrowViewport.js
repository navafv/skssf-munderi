import { useSyncExternalStore } from 'react'

// Mirrors the design system's 600 px breakpoint for responsive dialogs and controls.
let media
const getMedia = () => (media ??= window.matchMedia('(width < 37.5rem)'))

function subscribe(listener) {
  const viewport = getMedia()
  viewport.addEventListener('change', listener)
  return () => viewport.removeEventListener('change', listener)
}

export function useNarrowViewport() {
  return useSyncExternalStore(subscribe, () => getMedia().matches, () => false)
}
