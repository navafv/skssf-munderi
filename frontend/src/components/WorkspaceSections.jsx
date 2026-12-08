import { useLocation } from 'react-router'
import { LinkTabs } from './ui'
import { useAuth } from '../lib/auth'

export function WorkspaceSections() {
  const { pathname, search } = useLocation()
  const { user } = useAuth()
  if (!user || user.must_change_password) return null
  const path = pathname.replace(/\/+$/, '')
  const zone = user.role === 'zone'
  const points = zone ? '/points' : '/my-points'
  const analytics = zone ? '/analytics' : '/performance'
  const query = new URLSearchParams(search)
  const isTransactionView = path !== points || [...query].some(([key, value]) =>
    value && (key === 'view' ? value === 'transactions' : key !== 'page' || value !== '1'))
  const active = path === '/rankings' ? 'rankings' : path === analytics ? 'analytics'
    : path === points || path.startsWith(points + '/') ? isTransactionView ? 'transactions' : 'overview' : ''
  if (!active) return null
  return <div className="points-section-tabs"><LinkTabs label="Points and rankings sections" current={active} items={[
    { id: 'overview', label: 'Points overview', to: points },
    { id: 'transactions', label: 'Transactions', to: points + '?view=transactions' },
    { id: 'rankings', label: 'Rankings', to: '/rankings' },
    { id: 'analytics', label: zone ? 'Performance' : 'My performance', to: analytics },
  ]} /></div>
}
