import { MoreHorizontal, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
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
      if (!viewport || viewport.scale !== 1) {
        dialog.style.removeProperty('--overlay-viewport-height')
        dialog.style.removeProperty('--overlay-viewport-bottom')
        return
      }
      dialog.style.setProperty('--overlay-viewport-height', viewport.height + 'px')
      dialog.style.setProperty('--overlay-viewport-bottom', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px')
    }
    fitViewport()
    dialog.showModal()
    viewport?.addEventListener('resize', fitViewport)
    viewport?.addEventListener('scroll', fitViewport)
    if (dialogCount++ === 0) {
      previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    return () => {
      viewport?.removeEventListener('resize', fitViewport)
      viewport?.removeEventListener('scroll', fitViewport)
      dialog.close()
      if (--dialogCount === 0) document.body.style.overflow = previousOverflow
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={ref} className={`overlay overlay--${placement} ${placement === 'drawer' ? 'drawer' : ''} ${wide ? 'overlay--wide' : ''}`}
      aria-labelledby={titleId} aria-modal="true"
      aria-describedby={description ? detailId : undefined}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
      <header className="overlay-header">
        <div><h2 id={titleId}>{title}</h2>{description && <p id={detailId} className="muted">{description}</p>}</div>
        <IconButton label="Close" icon={X} onClick={onClose} disabled={busy} autoFocus />
      </header>
      {children && <div className="overlay-content">{children}</div>}
      {actions && <footer className="overlay-actions actions">{actions}</footer>}
    </dialog>
  )
}

export function Modal(props) { return <Overlay {...props} /> }
export function Drawer(props) { return <Overlay {...props} placement="drawer" /> }

export function BottomSheet(props) { return <Overlay {...props} placement="sheet" /> }

export function ConfirmDialog({ confirmLabel = 'Confirm', destructive = false, busy, disabled, onConfirm, onClose, ...props }) {
  return <Overlay {...props} {...{ busy, onClose }} placement="confirmation" actions={<>
    <Button tone="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
    <Button tone={destructive ? 'destructive' : 'primary'} busy={busy} disabled={disabled} onClick={onConfirm}>{confirmLabel}</Button>
  </>} />
}

// Uses native button/link keyboard behavior without imposing an ARIA menu key model.
export function Dropdown({ label, trigger, children, align = 'end', onOpenChange }) {
  const [open, setOpen] = useState(false)
  const container = useRef(null)
  const button = useRef(null)
  const id = useId()
  function change(next) {
    setOpen(next)
    onOpenChange?.(next)
  }
  useEffect(() => {
    if (!open) return
    function outside(event) {
      if (!container.current?.contains(event.target)) {
        setOpen(false)
        onOpenChange?.(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, onOpenChange])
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

export function RowActions({ label, children, onOpenChange }) {
  return <Dropdown label={label} trigger={<MoreHorizontal aria-hidden="true" />} onOpenChange={onOpenChange}>{children}</Dropdown>
}

export function Tooltip({ label, children }) {
  const id = useId()
  return <span className="tooltip-anchor">{children(id)}<span className="tooltip" role="tooltip" id={id}>{label}</span></span>
}

export function Tabs({ items, value, onChange, label }) {
  const id = useId()
  const tabs = useRef([])
  const current = Math.max(0, items.findIndex((item) => item.id === value))
  return (
    <div>
      <div className="tabs" role="tablist" aria-label={label}>
        {items.map((item, index) => (
          <button key={item.id} ref={(element) => { tabs.current[index] = element }} type="button"
            id={`${id}-tab-${index}`} role="tab" aria-selected={index === current} tabIndex={index === current ? 0 : -1}
            aria-controls={`${id}-panel-${index}`} onClick={() => onChange(item.id)}
            onKeyDown={(event) => {
              const target = { ArrowLeft: (index - 1 + items.length) % items.length,
                ArrowRight: (index + 1) % items.length, Home: 0, End: items.length - 1 }[event.key]
              if (target === undefined) return
              event.preventDefault()
              onChange(items[target].id)
              tabs.current[target]?.focus()
            }}>{item.label}</button>
        ))}
      </div>
      {items.map((item, index) => <div key={item.id} id={`${id}-panel-${index}`} role="tabpanel"
        hidden={index !== current} aria-labelledby={`${id}-tab-${index}`} tabIndex={0}>{index === current && item.content}</div>)}
    </div>
  )
}
