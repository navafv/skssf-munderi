import { ArrowRight } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { BackLink, LinkTabs, PageContainer, PageHeader, TextLink } from '../components/ui'
import { useAuth } from '../lib/auth'
import { organizationTabs, settingsTabs } from '../lib/navigation'
import { AccountsPage } from './AccountsPage'
import { AccountSettingsPage } from './AuthPages'
import { OrganizationListPage, OwnOrganizationPage, ZoneSettingsPage } from './OrganizationsPage'

export function OrganizationsWorkspace() {
  const [params] = useSearchParams()
  const section = organizationTabs.some((tab) => tab.id === params.get('section')) ? params.get('section') : 'clusters'
  return <section className="stack">
    <PageHeader title="Organizations" />
    <LinkTabs label="Organization sections" current={section} items={organizationTabs} />
    {section === 'accounts' ? <AccountsPage embedded /> : <OrganizationListPage kind={section === 'units' ? 'unit' : 'cluster'} embedded />}
  </section>
}

export function SettingsWorkspace() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const zone = user.role === 'zone'
  const section = params.get('section')
  const selected = section === 'account' || (zone ? section === 'zone' : section === 'organization')
  const entries = settingsTabs(zone)
  if (zone) entries.splice(1, 0, { id: 'accounts', label: 'Organization accounts', to: '/organizations?section=accounts' })
  const descriptions = {
    account: 'Profile, password and sign-out', accounts: 'Manage portal accounts', zone: 'Zone name and operational profile',
    organization: 'Read-only organization profile', wings: 'Manage activity Wings', years: 'Manage reporting dates',
    audit: 'Review administrative actions',
  }
  return <PageContainer as="section" width="form" className="stack office-workspace">
    <PageHeader title={selected ? entries.find(({ id }) => id === section)?.label : 'Settings'}
      actions={selected && <BackLink to="/settings" className="desktop-back-action">Settings</BackLink>} />
    {!selected ? <ul className="office-family-grid">{entries.map(({ id, label, to }) => <li key={id}>
      <TextLink className="office-directory-link" {...{ to }}>
        <span><strong>{label}</strong><small>{descriptions[id]}</small></span><ArrowRight aria-hidden="true" />
      </TextLink>
    </li>)}</ul> : section === 'account' ? <AccountSettingsPage embedded />
      : zone ? <ZoneSettingsPage embedded /> : <OwnOrganizationPage embedded />}
  </PageContainer>
}
