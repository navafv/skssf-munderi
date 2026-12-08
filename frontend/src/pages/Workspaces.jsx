import { useSearchParams } from 'react-router'
import { LinkTabs, PageContainer, PageHeader } from '../components/ui'
import { useAuth } from '../lib/auth'
import { organizationTabs } from '../lib/navigation'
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
  return <PageContainer as="section" width="form" className="stack">
    <PageHeader title="Settings" />
    {section === 'account' || !zone && section !== 'organization' ? <AccountSettingsPage embedded />
      : zone ? <ZoneSettingsPage embedded /> : <OwnOrganizationPage embedded />}
  </PageContainer>
}

