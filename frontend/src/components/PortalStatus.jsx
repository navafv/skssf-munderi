import { Download, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Alert, Button } from './ui'
import { useNavigationGuard } from '../lib/useUnsaved'

export function PortalStatus({ children }) {
  const [offline, setOffline] = useState(!navigator.onLine)
  const [install, setInstall] = useState(null)
  const [waiting, setWaiting] = useState(null)
  const [applying, setApplying] = useState(false)
  const [problem, setProblem] = useState('')
  const [standalone, setStandalone] = useState(window.matchMedia('(display-mode: standalone)').matches || navigator.standalone)
  const stopUpdate = useRef(null)
  const guard = useNavigationGuard()

  useEffect(() => {
    const network = () => setOffline(!navigator.onLine)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    const onPrompt = (event) => { event.preventDefault(); setInstall(event) }
    const installed = () => { setStandalone(true); setInstall(null) }
    if (import.meta.env.PROD) {
      window.addEventListener('beforeinstallprompt', onPrompt)
      window.addEventListener('appinstalled', installed)
    }
    return () => {
      window.removeEventListener('online', network); window.removeEventListener('offline', network)
      window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', installed)
    }
  }, [])

  useEffect(() => {
    if (!import.meta.env.PROD || !window.isSecureContext || !('serviceWorker' in navigator)) return
    let disposed = false
    let registration
    let candidate
    function check() {
      if (disposed) return
      if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting)
    }
    function track() {
      candidate?.removeEventListener('statechange', check)
      candidate = registration.installing
      candidate?.addEventListener('statechange', check)
      check()
    }
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((value) => {
      if (disposed) return
      registration = value
      registration.addEventListener('updatefound', track)
      track()
    }).catch(() => {
      if (!disposed && navigator.onLine) setProblem('Offline installation and updates are unavailable. You can keep using the portal online.')
    })
    return () => {
      disposed = true
      registration?.removeEventListener('updatefound', track)
      candidate?.removeEventListener('statechange', check)
    }
  }, [])
  useEffect(() => () => stopUpdate.current?.(), [])

  function apply() {
    guard.confirm(() => {
      setApplying(true)
      setProblem('')
      const onChange = () => { stopUpdate.current?.(); guard.reload() }
      const timeout = window.setTimeout(() => {
        stopUpdate.current?.()
        setApplying(false)
        setProblem('The update did not finish. Try reloading the portal when online.')
      }, 12000)
      stopUpdate.current = () => {
        navigator.serviceWorker.removeEventListener('controllerchange', onChange)
        window.clearTimeout(timeout)
        stopUpdate.current = null
      }
      navigator.serviceWorker.addEventListener('controllerchange', onChange, { once: true })
      waiting.postMessage({ type: 'ACTIVATE_PORTAL_UPDATE' })
    })
  }

  async function promptInstall() {
    try { await install.prompt() }
    catch { setProblem('Use your browser’s Install or Add to Home Screen option if available.') }
    finally { setInstall(null) }
  }

  return children(<div className="portal-banners">
    {offline && <div className="portal-status"><Alert tone="warning" role="status">You’re offline. Reconnect to load records or save changes.</Alert></div>}
    {waiting && <div className="portal-status"><Alert tone="info" action={<Button tone="secondary" icon={RefreshCw} disabled={offline || applying} onClick={apply}>Reload with update</Button>}>
      An updated portal is ready.
    </Alert></div>}
    {problem && <div className="portal-status"><Alert tone="warning" action={<Button tone="quiet" onClick={() => setProblem('')}>Dismiss</Button>}>{problem}</Alert></div>}
    {import.meta.env.PROD && !standalone && !offline && <details className="portal-install">
      <summary>Install portal</summary>
      <p>Use your browser’s Install or Add to Home Screen option. On iPhone or iPad, open Safari’s Share menu.</p>
      {install && <Button icon={Download} tone="secondary" onClick={promptInstall}>Install app</Button>}
    </details>}
  </div>)
}
