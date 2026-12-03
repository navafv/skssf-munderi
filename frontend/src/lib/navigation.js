import { Bell, FileText, Megaphone, ChartNoAxesColumnIncreasing, Trophy, Building2, CalendarDays, ClipboardList, House, LayoutDashboard, List, LockKeyhole, Network, Settings, SlidersHorizontal, Wallet, UsersRound } from 'lucide-react'
import { configLink, sections } from './activityConfiguration'

const home = { path: '/', label: 'Home', icon: House }
const notifications = { path: '/notifications', label: 'Notifications', icon: Bell }
const announcements = { path: '/announcements', label: 'Announcements', icon: Megaphone }
const reports = { path: '/reports', label: 'Reports', icon: FileText }
const myReports = { ...reports, label: 'My Reports' }
const dashboard = { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }
const clusters = { path: '/clusters', label: 'Clusters', icon: Network }
const units = { path: '/units', label: 'Units', icon: Building2 }
const committees = { path: "/committees", label: "Committees", icon: UsersRound }
const myCommittee = { ...committees, label: 'My Committee' }
const accounts = { path: '/accounts', label: 'Accounts', icon: UsersRound }
const events = { path: "/events", label: "Events", icon: CalendarDays }
const assignedEvents = { path: '/assigned-events', label: 'Assigned Events', icon: List }
const eventCalendar = { path: '/assigned-events/calendar', label: 'Event Calendar', icon: CalendarDays }
const activity = { path: '/activity', label: 'Activity log', icon: ClipboardList }
const myActivities = { path: "/my-activities", label: "My Activities", icon: ClipboardList }
const rankings = { path: '/rankings', label: 'Rankings', icon: Trophy }
const analytics = { path: '/analytics', label: 'Analytics', icon: ChartNoAxesColumnIncreasing }
const performance = { path: '/performance', label: 'My Performance', icon: ChartNoAxesColumnIncreasing }
const myPoints = { path: '/my-points', label: 'My Points', icon: Wallet }
const points = { path: '/points', label: 'Points Management', icon: Wallet }
const submittedActivities = { path: "/activities", label: "Activity Review", icon: ClipboardList }
const configuration = { path: "/activity-configuration", label: "Activity configuration", icon: SlidersHorizontal }
const zoneSettings = { path: '/settings', label: 'Settings', icon: Settings }
const profile = { path: '/organization', label: 'My Organization', icon: Building2 }
const accountSettings = { path: '/account', label: 'Account Settings', icon: Settings }
const password = { path: '/account/password', label: 'Change password', icon: LockKeyhole }

export const roleNames = { zone: 'Zone', cluster: 'Cluster', unit: 'Unit' }

export function navigationFor(user) {
  if (!user) return [home]
  if (user.must_change_password) return [password]
  if (user.role === 'zone') return [dashboard, clusters, units, committees, events, submittedActivities, rankings, analytics, reports, announcements, notifications, points, accounts, configuration, activity, zoneSettings]
  return [dashboard, assignedEvents, eventCalendar, myActivities, rankings, performance, myPoints, myReports, announcements, notifications, profile, myCommittee, accountSettings]
}

export function breadcrumbsFor(path, temporary, role) {
  const committee = role === 'zone' ? committees : myCommittee
  const item = [dashboard, clusters, units, committee, events, assignedEvents, eventCalendar, myActivities, myPoints, submittedActivities, rankings, analytics, points, accounts,
    configuration, activity, zoneSettings, profile, performance, notifications, announcements, role === 'zone' ? reports : myReports, accountSettings, password]
    .find((entry) => entry.path === path)
  if (!item) {
    if (path.startsWith(configuration.path + '/')) {
      const section = path.split('/')[2]
      if (!Object.hasOwn(sections, section)) return [dashboard, configuration]
      const entry = { path: configLink(section), label: sections[section].title }
      if (path === entry.path) return [dashboard, configuration, entry]
      return [dashboard, configuration, entry, { path, label: path.endsWith('/edit') ? 'Edit' : path.endsWith('/new') ? 'Create' : 'Details' }]
    }
    const root = [clusters, units, committee, events, assignedEvents, myActivities, submittedActivities, points, notifications, announcements].find((entry) => path.startsWith(entry.path + '/'))
    if (!root) return []
    const label = { "/events/calendar": "Calendar", "/committees/terms": "Terms", "/committees/designations": "Designations", "/committees/transition": "Copy members", "/points/adjust": "Post adjustment", "/notifications/reminders": "Reminder settings" }[path]
      || (path.endsWith("/reverse") ? "Reverse adjustment" : path.endsWith("/correction") ? "Correction draft" : path.endsWith("/edit") ? "Edit" : path.endsWith("/new") ? "Create" : "Details")
    return [dashboard, root, { path, label }]
  }
  if (temporary || item === dashboard) return [item]
  return item === password ? [dashboard, accountSettings, password] : [dashboard, item]
}

export function profileName(user) {
  return [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username
}
