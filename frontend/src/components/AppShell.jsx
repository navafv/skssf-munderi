import { PortalStatus } from "./PortalStatus"
import { Building2, ChevronDown, ChevronRight, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { breadcrumbsFor, navigationFor, profileName, roleNames } from '../lib/navigation'
import { themes, useTheme } from '../lib/preferences'
import { Drawer, Dropdown } from './overlays'
import { useToast } from './Toast'
import { NavigationGuard, useNavigationGuard } from '../lib/useUnsaved'
import { useSubmission } from '../lib/useSubmission'
import { Avatar, Badge, Button, IconButton, Radio, Skeleton } from './ui'

const NotificationBell = lazy(() => import('../pages/Notifications').then((module) => ({ default: module.NotificationBell })))

function Brand({ compact = false }) {
  const { name, logo_url } = useBranding()
  const [failed, setFailed] = useState(null)
  return <Link className="brand" to="/" aria-label={name + " home"}>
    <span className="brand-mark">{logo_url && logo_url !== failed ? <img src={logo_url} alt="" onError={() => setFailed(logo_url)} /> : <Building2 aria-hidden="true" />}</span>
    {!compact && <span><strong>{name}</strong></span>}
  </Link>
}

function Navigation({ groups, compact = false }) {
  const { pathname } = useLocation()
  const groupsWithDetailRoutes = ['/clusters', '/units', '/committees', '/activity-configuration', '/events',
    '/assigned-events', '/my-activities', '/activities', '/points', '/announcements', '/notifications']
  return <nav className="workspace-nav" aria-label="Workspace navigation">
    {groups.map(({ title, items }) => <section className="workspace-nav-group" aria-label={title} key={title}>
      {!compact && <h2>{title}</h2>}
      {items.map(({ path, label, icon: Icon }) => (
        <NavLink key={path} to={path} className="workspace-link"
          end={!groupsWithDetailRoutes.includes(path) || pathname === path + '/calendar'}
          aria-label={compact ? label : undefined} title={compact ? label : undefined}>
          <Icon aria-hidden="true" />{!compact && <span>{label}</span>}
        </NavLink>
      ))}
    </section>)}
  </nav>
}

function ThemeControl() {
  const { theme, setTheme } = useTheme()
  return <Dropdown label="Appearance" trigger={<><Sun className="theme-sun" aria-hidden="true" /><Moon className="theme-moon" aria-hidden="true" /></>}>
    <fieldset className="menu-options"><legend>Appearance</legend>{themes.map((value) =>
      <Radio key={value} label={value[0].toUpperCase() + value.slice(1)} name="appearance" checked={theme === value} onChange={() => setTheme(value)} />)}</fieldset>
  </Dropdown>
}

export function AppShell() {
  const { user } = useAuth()
  const identity = user ? `${user.id}:${user.role}:${user.organization.id}` : 'guest'
  return <NavigationGuard key={identity}><PortalShell /></NavigationGuard>
}

function PortalShell() {
  const { user, loading, signOut } = useAuth()
  const { portal_title } = useBranding()
  const location = useLocation()
  const toast = useToast()
  const [compact, setCompact] = useState(false)
  const [drawerAt, setDrawerAt] = useState(null)
  const { busy, submit } = useSubmission()
  const guard = useNavigationGuard()
  const groups = navigationFor(user)
  const workspace = user && location.pathname !== '/' && location.pathname !== '/login'
  const crumbs = workspace ? breadcrumbsFor(location.pathname, user.must_change_password, user.role) : []
  useEffect(() => {
    setDrawerAt((key) => key === location.key ? key : null)
  }, [location.key])

  function logout() {
    guard.confirm(() => submit(async () => {
      try { await signOut() } catch (error) { toast({ tone: 'danger', message: error.message }) }
    }))
  }

  const account = user && <Dropdown label="Account menu" trigger={<>
    <Avatar name={profileName(user)} /><span className="profile-summary"><strong>{profileName(user)}</strong><small>{roleNames[user.role]} account</small></span>
    <ChevronDown className="profile-chevron" aria-hidden="true" />
  </>}>{(close) => <>
    <div className="menu-profile"><strong>{profileName(user)}</strong><small>{user.organization.name}</small></div>
    <Link to={user.must_change_password ? '/account/password' : '/account'} className="menu-item" onClick={close}>
      {user.must_change_password ? 'Change password' : 'Account settings'}
    </Link>
    <button className="menu-item" type="button" onClick={() => { close(); logout() }} disabled={busy}><LogOut aria-hidden="true" />Sign out</button>
  </>}</Dropdown>

  return (
    <div className={`app-shell ${workspace ? 'app-shell--workspace' : ''} ${compact ? 'app-shell--compact' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      {workspace && <aside className="sidebar">
        <div className="sidebar-brand"><Brand compact={compact} /></div>
        {!compact && <div className="sidebar-org"><span>{user.organization.name}</span><Badge tone="info">{roleNames[user.role]} workspace</Badge></div>}
        <Navigation groups={groups} compact={compact} />
        <div className="sidebar-footer"><Button tone="quiet" icon={compact ? PanelLeftOpen : PanelLeftClose}
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!compact} onClick={() => setCompact((value) => !value)}>
          {!compact && 'Collapse sidebar'}
        </Button></div>
      </aside>}
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-inner">
            {workspace ? <>
              <div className="mobile-start"><IconButton label="Open navigation" icon={Menu}
                onClick={() => setDrawerAt(location.key)} /><strong>{user.organization.name}</strong></div>
              {crumbs.length > 0 && <nav className="breadcrumbs" aria-label="Breadcrumb">
                {crumbs.map((crumb, index) => <span key={crumb.path}>
                  {index > 0 && <ChevronRight aria-hidden="true" />}
                  {index === crumbs.length - 1 ? <span aria-current="page">{crumb.label}</span> : <Link to={crumb.path}>{crumb.label}</Link>}
                </span>)}
              </nav>}
            </> : <Brand />}
            <div className="topbar-actions">
              <ThemeControl />
              {user && !user.must_change_password && <Suspense fallback={null}><NotificationBell key={user.id} /></Suspense>}
              {user ? account : !loading && location.pathname !== '/login' && <Button to="/login" tone="secondary">Sign in</Button>}
            </div>
          </div>
        </header>
        <PortalStatus />
        <main id="main-content" className="main-content" tabIndex={-1}>
          <Suspense fallback={<Skeleton label="Loading workspace…" />}><Outlet /></Suspense>
        </main>
        {!workspace && <footer className="public-footer">{portal_title}</footer>}
      </div>
      {workspace && drawerAt === location.key && <Drawer title="Workspace navigation" description={user.organization.name} onClose={() => setDrawerAt(null)}>
        <Navigation groups={groups} />
      </Drawer>}
    </div>
  )
}
