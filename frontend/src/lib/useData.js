import { useCallback, useEffect, useState } from 'react'
import { subscribeRead } from './api'

export function useData(path, { delay = 0, publicRead = false, keepOnReload = false } = {}) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState({ path: null })
  const reload = useCallback(() => setRevision((value) => value + 1), [])
  useEffect(() => {
    if (!path) return
    let active = true
    let request
    function load() {
      request = subscribeRead(path, { publicRead })
      request.promise.then((data) => {
        if (active) setResult({ path, revision, data })
      }).catch((error) => {
        if (active && error.name !== 'AbortError') setResult({ path, revision, error })
      })
    }
    const timer = delay ? window.setTimeout(load, delay) : null
    if (!delay) load()
    return () => {
      active = false
      if (timer !== null) window.clearTimeout(timer)
      request?.release()
    }
  }, [path, revision, delay, publicRead])
  const refreshing = Boolean(keepOnReload && path && result.path === path && result.data && result.revision !== revision)
  const current = result.path === path && (result.revision === revision || refreshing) ? result : {}
  return { ...current, reload, refreshing }
}
