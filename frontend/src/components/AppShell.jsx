import { ChevronDown, Ellipsis, LogOut, PanelLeftClose, PanelLeftOpen, UserRound } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigationType } from 'react-router'
import { useAuth } from '../lib/auth'
import { navigationFor, profileName, roleNames, workspaceContext } from '../lib/navigation'
import { useSubmission } from '../lib/useSubmission'
import { NavigationGuard, useNavigationGuard } from '../lib/useUnsaved'
import { AccountMenu, BottomSheet } from './overlays'
import { PortalStatus } from './PortalStatus'
import { useToast } from './Toast'
import { WorkspaceSections } from './WorkspaceSections'
import { Avatar, BackLink, BrandMark, Breadcrumbs, Button, IconButton, MobileNavItem, PageContainer, SidebarItem, Skeleton } from './ui'

const NotificationBell = lazy(() => import('../pages/Notifications').then((module) => ({ default: module.NotificationBell })))

function Identity({ compact = false, to = '/' }) {
  return <Link className="shell-brand" to={to} aria-label="SKSSF Munderi home" title={compact ? 'SKSSF Munderi' : undefined}>
    <BrandMark />{!compact && <span>SKSSF Munderi<small>Zone portal</small></span>}
  </Link>
}

function ContentOutlet({ authorization = false }) {
  const { pathname, hash } = useLocation()
  const action = useNavigationType()
  const previous = useRef(pathname)
  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    if (!hash && action !== 'POP') {
      document.getElementById('main-content')?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
  }, [pathname, hash, action])
  return <PageContainer as="main" id="main-content" className={authorization ? 'auth-content' : 'shell-content'} tabIndex={-1}>
    {!authorization && <WorkspaceSections />}
    <Suspense fallback={<Skeleton label={authorization ? 'Loading account…' : 'Loading workspace…'} />}><Outlet /></Suspense>
  </PageContainer>
}

function AuthenticationLayout({ status }) {
  const { user } = useAuth()
  const { logout, busy } = useSignOut()
  return <div className="auth-shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="auth-brand"><Identity />
      {user && <Button icon={LogOut} tone="ghost" disabled={busy} onClick={logout}>Sign out</Button>}
    </header>
    {status}
    <ContentOutlet authorization />
  </div>
}

function AccountIdentity({ user }) {
  return <div className="shell-account-identity">
    <Avatar name={profileName(user)} />
    <div><strong>{profileName(user)}</strong><small>{user.organization.name} · {roleNames[user.role]}</small></div>
  </div>
}

function AccountActions({ close, logout, busy, mobile = false }) {
  return <>
    {!mobile && <Link className="menu-item" to="/settings?section=account" onClick={close}><UserRound aria-hidden="true" />My account</Link>}
    <Link className="menu-item" to="/account/password" onClick={close}>Change password</Link>
    <button className="menu-item" type="button" disabled={busy} onClick={() => { close(); logout() }}>
      <LogOut aria-hidden="true" />Sign out
    </button>
  </>
}

function Sidebar({ items, current, compact, user }) {
  return <aside className="shell-sidebar" id="desktop-sidebar">
    <Identity compact={compact} to="/dashboard" />
    <nav className="shell-primary" aria-label="Desktop navigation">
      {items.map((item) => <SidebarItem key={item.id} to={item.path} label={item.label} icon={item.icon}
        compact={compact} current={current?.id === item.id} />)}
    </nav>
    <div className="shell-sidebar-footer" title={compact ? user.organization.name : undefined}>
      <Avatar name={user.organization.name} />
      {!compact && <div><strong>{user.organization.name}</strong><small>{roleNames[user.role]} workspace</small></div>}
    </div>
  </aside>
}

function WorkspaceToolbar({ context, compact, toggle, user, logout, busy }) {
  const collapseLabel = compact ? 'Expand sidebar' : 'Collapse sidebar'
  return <header className="shell-toolbar">
    <div className="shell-toolbar-inner">
      <div className="desktop-toolbar">
        <IconButton label={collapseLabel} icon={compact ? PanelLeftOpen : PanelLeftClose}
          aria-controls="desktop-sidebar" aria-expanded={!compact} onClick={toggle} />
        <Breadcrumbs items={context.crumbs} />
      </div>
      <div className="mobile-header">
        {context.back && <BackLink to={context.back} iconOnly aria-label="Back to section" />}
        {!context.back && <BrandMark />}
        <span className="mobile-title">{context.title}</span>
      </div>
      <div className="shell-header-actions">
        <Suspense fallback={null}><NotificationBell /></Suspense>
        <div className="desktop-account">
          <AccountMenu trigger={<><Avatar name={profileName(user)} /><ChevronDown aria-hidden="true" /></>}>{(close) => <>
            <AccountIdentity user={user} /><AccountActions {...{ close, logout, busy }} />
          </>}</AccountMenu>
        </div>
      </div>
    </div>
  </header>
}

function MobileNavigation({ items, more, current, user, logout, busy }) {
  const location = useLocation()
  const [openedAt, setOpenedAt] = useState(null)
  const open = openedAt === location.key
  const close = () => setOpenedAt(null)
  useEffect(() => { setOpenedAt((key) => key === location.key ? key : null) }, [location.key])
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)')
    const handle = () => { if (desktop.matches) close() }
    desktop.addEventListener('change', handle)
    return () => desktop.removeEventListener('change', handle)
  }, [])
  return <>
    <nav className="shell-bottom-nav" aria-label="Mobile navigation">
      {items.map((item) => <MobileNavItem key={item.id} to={item.path} label={item.label} icon={item.icon}
        current={current?.id === item.id} />)}
      <MobileNavItem label="More" icon={Ellipsis} current={Boolean(current && !items.some((item) => item.id === current.id))}
        onClick={() => setOpenedAt(location.key)} expanded={open} />
    </nav>
    {open && <BottomSheet title="More" onClose={close}>
      <AccountIdentity user={user} />
      <nav className="more-links" aria-label="More destinations">
        {more.map(({ id, path, label, icon: Icon }) => <Link key={id} to={path} className="menu-item"
          aria-current={id === current?.id || path === location.pathname ? 'page' : undefined} onClick={close}>
          <Icon aria-hidden="true" />{label}
        </Link>)}
      </nav>
      <div className="more-account"><AccountActions mobile {...{ close, logout, busy }} /></div>
    </BottomSheet>}
  </>
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const viewport = window.visualViewport
    const narrow = window.matchMedia('(width < 64rem)')
    let width = window.innerWidth
    let baseline = window.innerHeight
    let frame
    function measure() {
      const resized = window.innerWidth !== width
      width = window.innerWidth
      const field = document.activeElement
      const editable = field?.matches('textarea, [contenteditable="true"], input:not([type]), input:is([type="text"], [type="search"], [type="password"], [type="email"], [type="tel"], [type="url"], [type="number"])')
      const visible = viewport?.height ?? window.innerHeight
      if (resized || !editable) baseline = window.innerHeight
      else baseline = Math.max(baseline, window.innerHeight)
      setOpen(Boolean(narrow.matches && editable && (viewport?.scale ?? 1) === 1 && baseline - visible > 120))
    }
    function schedule() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    schedule()
    viewport?.addEventListener('resize', schedule)
    window.addEventListener('resize', schedule)
    document.addEventListener('focusin', schedule)
    document.addEventListener('focusout', schedule)
    return () => {
      cancelAnimationFrame(frame)
      viewport?.removeEventListener('resize', schedule)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('focusin', schedule)
      document.removeEventListener('focusout', schedule)
    }
  }, [])
  return open
}

function useSignOut() {
  const { signOut } = useAuth()
  const guard = useNavigationGuard()
  const toast = useToast()
  const { submit, busy } = useSubmission()
  function logout() {
    guard.confirm(() => submit(async () => {
      try { await signOut() } catch (error) { toast({ tone: 'danger', message: error.message }) }
    }))
  }
  return { logout, busy }
}

function WorkspaceLayout({ user, status }) {
  const location = useLocation()
  const [compact, setCompact] = useState(false)
  const { logout, busy } = useSignOut()
  const keyboard = useKeyboardOpen()
  const nav = navigationFor(user.role)
  const context = workspaceContext(location, user.role)
  return <div className={`workspace-shell ${compact ? 'workspace-shell--compact' : ''}`} data-keyboard={keyboard || undefined}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <Sidebar items={nav.primary} current={context.current} {...{ compact, user }} />
    <div className="workspace-frame">
      <WorkspaceToolbar {...{ compact, user, context, logout, busy }} toggle={() => setCompact((value) => !value)} />
      {status}
      <ContentOutlet />
    </div>
    <MobileNavigation items={nav.mobile} more={nav.more} current={context.current} {...{ user, logout, busy }} />
  </div>
}

export function AppShell() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const key = user ? `${user.id}:${user.role}:${user.organization.id}` : 'guest'
  const workspace = user && !user.must_change_password && !['/', '/login', '/account/password'].includes(pathname.replace(/\/+$/, '').toLowerCase() || '/')
  return <NavigationGuard key={key}><PortalStatus>{(status) => workspace
    ? <WorkspaceLayout {...{ user, status }} /> : <AuthenticationLayout status={status} />}
  </PortalStatus></NavigationGuard>
}
