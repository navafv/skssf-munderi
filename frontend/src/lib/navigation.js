import { House, LayoutDashboard, LockKeyhole, Settings, UsersRound } from 'lucide-react'

const home = { path: '/', label: 'Home', icon: House }
const dashboard = { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }
const accounts = { path: '/accounts', label: 'Accounts', icon: UsersRound }
const settings = { path: '/account', label: 'Account settings', icon: Settings }
const password = { path: '/account/password', label: 'Change password', icon: LockKeyhole }

export const roleNames = { zone: 'Zone', cluster: 'Cluster', unit: 'Unit' }

export function navigationFor(user) {
  if (!user) return [home]
  if (user.must_change_password) return [password]
  return [dashboard, ...(user.role === 'zone' ? [accounts] : []), settings]
}

export function breadcrumbsFor(path, temporary) {
  const item = [dashboard, accounts, settings, password].find((entry) => entry.path === path)
  if (!item) return []
  if (temporary || item === dashboard) return [item]
  return item === password ? [dashboard, settings, password] : [dashboard, item]
}

export function profileName(user) {
  return [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username
}
