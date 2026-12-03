import { useRef, useState } from 'react'

export function useSubmission() {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)

  async function submit(operation) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try { return await operation() }
    finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, submit }
}
