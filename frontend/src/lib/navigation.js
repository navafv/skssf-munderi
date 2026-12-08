import { useLocation } from 'react-router'
import { eventCalendarBack } from './events'
import { Building2, CalendarDays, ClipboardList, FileText, House, LayoutDashboard, Megaphone, Settings, Trophy, Wallet } from 'lucide-react'

export const roleNames = { zone: 'Zone', cluster: 'Cluster', unit: 'Unit' }

function entry(id, label, path, icon, paths = [path]) {
  return { id, label, path, icon, paths }
}

const dashboard = entry('home', 'Dashboard', '/dashboard', LayoutDashboard)
const home = { ...dashboard, label: 'Home', icon: House }
const organization = entry('organizations', 'Organizations', '/organizations', Building2, ['/organizations', '/clusters', '/units', '/accounts'])
const events = entry('events', 'Events', '/events', CalendarDays)
const assigned = entry('events', 'Events', '/assigned-events', CalendarDays)
const reviews = entry('activities', 'Activities', '/activities', ClipboardList)
const activities = entry('activities', 'My Activities', '/my-activities', ClipboardList)
const rankings = entry('rankings', 'Points & Rankings', '/rankings', Trophy, ['/rankings', '/points', '/analytics'])
const localRankings = entry('rankings', 'Rankings', '/rankings', Trophy, ['/rankings', '/my-points', '/performance'])
const announcements = entry('announcements', 'Announcements', '/announcements', Megaphone)
const reports = entry('reports', 'Reports', '/reports', FileText)
const settings = entry('settings', 'Settings', '/settings', Settings, ['/settings', '/account', '/organization'])
const zoneSettings = { ...settings, paths: [...settings.paths, '/activity-configuration', '/activity'] }

const zonePrimary = [dashboard, organization, events, reviews, rankings, announcements, reports, zoneSettings]
const localPrimary = [home, assigned, activities, localRankings, announcements, { ...reports, label: 'My Reports' }, settings]
const mobileLabels = { home: 'Home', events: 'Events', activities: 'Activities', rankings: 'Rankings' }

export const organizationTabs = [
  { id: 'clusters', label: 'Clusters', to: '/organizations' },
  { id: 'units', label: 'Units', to: '/organizations?section=units' },
  { id: 'accounts', label: 'Accounts', to: '/organizations?section=accounts' },
]

export function settingsTabs(isZone) {
  return [
    { id: 'account', label: 'Account and security', to: '/settings?section=account' },
    ...(isZone ? [
      { id: 'zone', label: 'Portal profile', to: '/settings?section=zone' },
      { id: 'wings', label: 'Wings', to: '/activity-configuration/wings' },
      { id: 'years', label: 'Reporting years', to: '/activity-configuration/years' },
      { id: 'audit', label: 'Audit history', to: '/activity' },
    ] : [
      { id: 'organization', label: 'My organization', to: '/settings?section=organization' },
    ]),
  ]
}

export function navigationFor(role) {
  const zone = role === 'zone'
  const primary = zone ? zonePrimary : localPrimary
  return {
    primary,
    mobile: primary.filter(({ id }) => mobileLabels[id]).map((item) => ({ ...item, label: mobileLabels[item.id] })),
    more: [
      ...primary.filter(({ id }) => !mobileLabels[id]),
      ...(!zone ? [entry('points', 'My points history', '/my-points', Wallet)] : []),
    ],
  }
}

const within = (pathname, base) => pathname === base || pathname.startsWith(base + '/')

// Route entry state only. The visible URL and server authorization remain authoritative.
export function useListOrigin() {
  const { pathname, search } = useLocation()
  return { portalList: { pathname, search }, directlyFromList: true }
}

export function carriedListOrigin(state) {
  return state?.portalList ? { portalList: state.portalList } : undefined
}

function matchingOrigin(origin, fallback) {
  if (!origin || typeof origin.pathname !== 'string' || typeof origin.search !== 'string' ||
    origin.pathname !== fallback.split('?')[0] || (origin.search && !/^\?[^#\\]*$/u.test(origin.search))) return null
  return origin.pathname + origin.search
}

export function returnToList(location, fallback) {
  return matchingOrigin(location.state?.portalList, fallback) || fallback
}

export function useEditorOrigin() {
  const { pathname, search, state } = useLocation()
  return { ...carriedListOrigin(state), portalEditor: { pathname, search } }
}

export function editorReturn(state, fallback) {
  return matchingOrigin(state?.portalEditor, fallback)
}

const labels = {
  '/clusters': 'Clusters', '/units': 'Units', '/events/calendar': 'Calendar', '/assigned-events/calendar': 'Calendar',
  '/points': 'Points history', '/points/adjust': 'Post adjustment', '/my-points': 'My points history',
  '/analytics': 'Analytics', '/performance': 'My performance', '/account/password': 'Change password',
  '/activity': 'Audit history', '/activity-configuration/wings': 'Wings', '/activity-configuration/years': 'Reporting years',
  '/notifications': 'Notifications',
}

export function workspaceContext(location, role) {
  const { primary } = navigationFor(role)
  const pathname = location.pathname.replace(/\/+$/, '') || '/'
  const current = primary.find((item) => item.paths.some((base) => within(pathname, base)))
  const search = new URLSearchParams(location.search)
  const section = search.get('section')
  let parent = current?.path
  let label = labels[pathname]
  let back
  if (pathname === '/reports' && search.get('family')) {
    parent = search.get('report') ? '/reports?' + new URLSearchParams({ family: search.get('family') }) : '/reports'
    back = parent
    label = search.get('report') ? 'Report preview' : 'Report family'
  }
  if (pathname === '/settings') label = settingsTabs(role === 'zone').find((tab) => tab.id === section)?.label
  if (current?.id === 'organizations' && /^\/(clusters|units)\//.test(pathname)) {
    const group = pathname.split('/')[1]
    parent = organizationTabs.find((tab) => tab.id === group).to
  }
  const configuration = pathname.match(/^\/activity-configuration\/(wings|years)\/(.+)$/u)
  if (configuration && current?.id === 'settings') parent = `/activity-configuration/${configuration[1]}`
  if (current && pathname !== current.path && !label) {
    label = pathname.endsWith('/edit') ? 'Edit record' : pathname.endsWith('/new') ? 'Create record'
      : pathname.endsWith('/reverse') ? 'Reverse transaction' : pathname.endsWith('/correction') ? 'Correction draft' : 'Details'
  }
  const recordRoute = /^\/(?:events|assigned-events|my-activities|activities|announcements|clusters|units|activity-configuration\/(?:wings|years))\/(?:\d+|new|calendar)(?:\/|$)/u
  if (current && recordRoute.test(pathname)) parent = returnToList(location, parent)
  if (current && (pathname !== current.path || label)) back = parent
  if (current && /\/(edit|correction)$/.test(pathname) && !location.state?.directlyFromList) back = pathname.replace(/\/(edit|correction)$/, '') + (pathname.startsWith('/events/') ? location.search : '')
  if ((role === 'zone' ? /^\/events\/\d+$/u : /^\/assigned-events\/\d+$/u).test(pathname)) {
    back = eventCalendarBack(search, role !== 'zone') || back
  }
  const calendar = role === 'zone' ? '/events/calendar' : '/assigned-events/calendar'
  if (/^\/(?:announcements|activities|my-activities)\/\d+$/u.test(pathname) &&
    location.state?.portalList?.pathname === calendar) back = returnToList(location, calendar)
  if (pathname === '/notifications') back = '/dashboard'
  if (pathname === '/points/adjust') back = returnToList(location, '/points')
  const reversal = pathname.match(/^\/points\/([^/]+)\/reverse$/u)
  if (reversal && current?.id === 'rankings') back = '/points?' + new URLSearchParams({ transaction: reversal[1] })
  const crumbs = []
  if (pathname !== '/dashboard') crumbs.push({ path: '/dashboard', label: primary[0].label })
  if (current && current.id !== 'home' && current.path !== pathname) crumbs.push({ path: current.path, label: current.label })
  if (parent && parent.split('?')[0] !== current?.path && parent !== pathname) {
    const parentPath = parent.split('?')[0]
    crumbs.push({ path: parent, label: labels[parentPath] ||
      organizationTabs.find((tab) => tab.to === parent)?.label || 'Directory' })
  }
  if (['/settings', '/reports'].includes(pathname) && label) crumbs.push({ path: pathname, label: current?.label || 'Settings' })
  const title = label || current?.label || 'Page not found'
  const path = pathname + location.search
  crumbs.push({ path, label: title })
  return { current, title, back, crumbs }
}

export function profileName(user) {
  return [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username
}
