import { Building2, CalendarDays, ClipboardList, House, LayoutDashboard, LockKeyhole, Network, Settings, SlidersHorizontal, UsersRound } from 'lucide-react'
import { configLink, sections } from './activityConfiguration'

const home = { path: '/', label: 'Home', icon: House }
const dashboard = { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }
const clusters = { path: '/clusters', label: 'Clusters', icon: Network }
const units = { path: '/units', label: 'Units', icon: Building2 }
const committees = { path: "/committees", label: "Committees", icon: UsersRound }
const accounts = { path: '/accounts', label: 'Accounts', icon: UsersRound }
const events = { path: "/events", label: "Events", icon: CalendarDays }
const activity = { path: '/activity', label: 'Activity log', icon: ClipboardList }
const configuration = { path: "/activity-configuration", label: "Activity configuration", icon: SlidersHorizontal }
const zoneSettings = { path: '/settings', label: 'Settings', icon: Settings }
const profile = { path: '/organization', label: 'Organization profile', icon: Building2 }
const accountSettings = { path: '/account', label: 'Account settings', icon: Settings }
const password = { path: '/account/password', label: 'Change password', icon: LockKeyhole }

export const roleNames = { zone: 'Zone', cluster: 'Cluster', unit: 'Unit' }

export function navigationFor(user) {
  if (!user) return [home]
  if (user.must_change_password) return [password]
  if (user.role === 'zone') return [dashboard, clusters, units, committees, events, accounts, configuration, activity, zoneSettings]
  return [dashboard, profile, committees, accountSettings]
}

export function breadcrumbsFor(path, temporary) {
  const item = [dashboard, clusters, units, committees, events, accounts, configuration, activity, zoneSettings, profile, accountSettings, password]
    .find((entry) => entry.path === path)
  if (!item) {
    if (path.startsWith(configuration.path + '/')) {
      const section = path.split('/')[2]
      if (!Object.hasOwn(sections, section)) return [dashboard, configuration]
      const entry = { path: configLink(section), label: sections[section].title }
      if (path === entry.path) return [dashboard, configuration, entry]
      return [dashboard, configuration, entry, { path, label: path.endsWith('/edit') ? 'Edit' : path.endsWith('/new') ? 'Create' : 'Details' }]
    }
    const root = [clusters, units, committees, events].find((entry) => path.startsWith(entry.path + '/'))
    if (!root) return []
    const label = { "/events/calendar": "Calendar", "/committees/terms": "Terms", "/committees/designations": "Designations", "/committees/transition": "Copy members" }[path]
      || (path.endsWith("/edit") ? "Edit" : path.endsWith("/new") ? "Create" : "Details")
    return [dashboard, root, { path, label }]
  }
  if (temporary || item === dashboard) return [item]
  return item === password ? [dashboard, accountSettings, password] : [dashboard, item]
}

export function profileName(user) {
  return [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username
}
