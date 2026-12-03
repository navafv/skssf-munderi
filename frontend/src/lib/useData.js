import { useEffect, useState } from 'react'
import { apiRequest } from './api'

export function useData(path) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState({ path: null })
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    apiRequest(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult({ path, revision, data })
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ path, revision, error })
    })
    return () => controller.abort()
  }, [path, revision])
  const current = result.path === path && result.revision === revision ? result : {}
  return { ...current, reload: () => setRevision((value) => value + 1) }
}
