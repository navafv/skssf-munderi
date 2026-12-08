import { useLocation } from 'react-router'
import { LinkTabs } from './ui'
import { useAuth } from '../lib/auth'
import { settingsTabs } from '../lib/navigation'

export function WorkspaceSections() {
  const { pathname, search } = useLocation()
  const { user } = useAuth()
  if (!user || user.must_change_password) return null
  const path = pathname.replace(/\/+$/, '')
  const zone = user.role === 'zone'
  if (path === '/settings' || zone && (path === '/activity' || /^\/activity-configuration\/(wings|years)(?:\/|$)/.test(path))) {
    const items = settingsTabs(zone)
    const requested = new URLSearchParams(search).get('section')
    const active = path === '/activity' ? 'audit'
      : path.startsWith('/activity-configuration/') ? path.split('/')[2]
        : requested === 'account' || !zone && requested !== 'organization' ? 'account'
          : zone ? 'zone' : 'organization'
    return <LinkTabs label="Settings sections" current={active} items={items} />
  }
  const points = zone ? '/points' : '/my-points'
  const analytics = zone ? '/analytics' : '/performance'
  const active = path === '/rankings' ? 'rankings' : path === analytics ? 'analytics'
    : path === points || path.startsWith(points + '/') ? 'points' : ''
  if (!active) return null
  return <LinkTabs label="Points and rankings sections" current={active} items={[
    { id: 'rankings', label: 'Rankings', to: '/rankings' },
    { id: 'points', label: 'Points history', to: points },
    { id: 'analytics', label: zone ? 'Analytics' : 'My performance', to: analytics },
  ]} />
}
