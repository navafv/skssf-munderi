import { MoreHorizontal, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useNarrowViewport } from '../lib/useNarrowViewport'
import { Button, IconButton } from './ui/actions'

let dialogCount = 0
let previousOverflow

function Overlay({ title, description, children, actions, onClose, busy, placement = 'dialog', wide = false }) {
  const ref = useRef(null)
  const titleId = useId()
  const detailId = useId()
  useLayoutEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    const viewport = window.visualViewport
    function fitViewport() {
      const height = viewport && viewport.scale === 1 ? viewport.height : window.innerHeight
      if (height < 400) dialog.dataset.short = ''
      else delete dialog.dataset.short
      if (!viewport || viewport.scale !== 1) {
        dialog.style.removeProperty('--overlay-viewport-top')
        dialog.style.removeProperty('--overlay-viewport-height')
        dialog.style.removeProperty('--overlay-viewport-bottom')
        return
      }
      dialog.style.setProperty('--overlay-viewport-top', Math.max(0, viewport.offsetTop) + 'px')
      dialog.style.setProperty('--overlay-viewport-height', viewport.height + 'px')
      dialog.style.setProperty('--overlay-viewport-bottom', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px')
    }
    fitViewport()
    dialog.showModal()
    window.addEventListener('resize', fitViewport)
    viewport?.addEventListener('resize', fitViewport)
    viewport?.addEventListener('scroll', fitViewport)
    if (dialogCount++ === 0) {
      previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    return () => {
      window.removeEventListener('resize', fitViewport)
      viewport?.removeEventListener('resize', fitViewport)
      viewport?.removeEventListener('scroll', fitViewport)
      dialog.close()
      if (--dialogCount === 0) document.body.style.overflow = previousOverflow
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={ref} className={`overlay overlay--${placement} ${wide ? 'overlay--wide' : ''}`}
      aria-labelledby={titleId} aria-modal="true"
      aria-describedby={description ? detailId : undefined}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
      <header className="overlay-header">
        <div><h2 id={titleId}>{title}</h2>{description && <p id={detailId} className="muted">{description}</p>}</div>
        <IconButton label="Close" icon={X} onClick={onClose} disabled={busy} autoFocus />
      </header>
      {children && <div className="overlay-content" tabIndex={0} role="region" aria-labelledby={titleId}>{children}</div>}
      {actions && <footer className="overlay-actions actions">{actions}</footer>}
    </dialog>
  )
}

export function Modal(props) { return <Overlay {...props} /> }

export function BottomSheet(props) { return <Overlay {...props} placement="sheet" /> }

export function ConfirmDialog({ confirmLabel = 'Confirm', destructive = false, busy, disabled, onConfirm, onClose, ...props }) {
  return <Overlay {...props} {...{ busy, onClose }} placement="confirmation" actions={<>
    <Button tone="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
    <Button tone={destructive ? 'destructive' : 'primary'} busy={busy} disabled={disabled} onClick={onConfirm}>{confirmLabel}</Button>
  </>} />
}

// Uses native button/link keyboard behavior without imposing an ARIA menu key model.
export function Dropdown({ label, trigger, children, align = 'end' }) {
  const [open, setOpen] = useState(false)
  const container = useRef(null)
  const button = useRef(null)
  const id = useId()
  function change(next) {
    setOpen(next)
  }
  useEffect(() => {
    if (!open) return
    function outside(event) {
      if (!container.current?.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  function close() {
    change(false)
    button.current?.focus()
  }
  return (
    <div ref={container} className="dropdown"
      onBlur={(event) => { if (open && !event.currentTarget.contains(event.relatedTarget)) change(false) }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
      }}>
      <button ref={button} type="button" className="dropdown-trigger" aria-label={label}
        aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => change(!open)}>{trigger}</button>
      {open && <div id={id} className={`dropdown-panel dropdown-panel--${align}`}>{typeof children === 'function' ? children(close) : children}</div>}
    </div>
  )
}

export function AccountMenu(props) { return <Dropdown {...props} label="Account menu" /> }

export function RowActions({ label, children }) {
  const narrow = useNarrowViewport()
  const [open, setOpen] = useState(false)
  useEffect(() => { if (!narrow) setOpen(false) }, [narrow])
  if (!narrow) return <Dropdown label={label} trigger={<MoreHorizontal aria-hidden="true" />}>{children}</Dropdown>
  const close = () => setOpen(false)
  return <>
    <IconButton label={label} icon={MoreHorizontal} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} />
    {open && <BottomSheet title={label} onClose={close}><div className="sheet-menu">{children(close)}</div></BottomSheet>}
  </>
}
