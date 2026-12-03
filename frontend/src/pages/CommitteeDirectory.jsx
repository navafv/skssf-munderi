import { ArrowRight, Copy, LayoutGrid, List, Plus, Settings } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { CommitteeError, memberLink, memberStatus, OrganizationSelect, scopeLink, scopeQuery, startingScope } from '../components/CommitteeFields'
import { Alert, Avatar, Badge, Button, Card, DataTable, EmptyState, FilterBar, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useData } from '../lib/useData'

function primary(member) { return member.positions.find((position) => position.is_primary)?.designation_label || 'Unassigned' }

export function CommitteeDirectory() {
  const { key } = useLocation()
  return <Directory key={key} />
}

function Directory() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const zone = user.role === 'zone'
  const config = useData('committees/options/')
  const organizations = useData(zone ? 'accounts/organizations/' : null)
  const [scope, setScope] = useState(() => startingScope(user, params))
  const [mode, setMode] = useState('cards')
  const [filters, setFilters] = useState(() => ({ page: 1, sort: 'designation', term: params.get('term') || '' }))
  const termId = filters.term || config.data?.active_term
  const term = config.data?.terms.find((item) => String(item.id) === String(termId))
  const { data, error, reload } = useData(termId && scope.id ? 'committees/members/?' + new URLSearchParams({
    ...filters, ...scopeQuery(scope), term: termId,
  }) : null)
  if (config.error) return <CommitteeError error={config.error} retry={config.reload} />
  if (organizations.error) return <CommitteeError error={organizations.error} retry={organizations.reload} />
  if (!config.data || zone && !organizations.data) return <Skeleton label="Loading committee workspace…" />
  const options = config.data
  const groups = new Map()
  for (const member of data?.results ?? []) {
    const group = primary(member)
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push(member)
  }
  const columns = [
    { key: 'full_name', label: 'Member', rowHeader: true, render: (member) => <Button to={memberLink(member.id)} tone="quiet">
      <Avatar name={member.full_name} src={member.photo_url} />{member.full_name}
    </Button> },
    { key: 'designation', label: 'Designation', render: primary },
    { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email', render: (member) => member.email || '—' },
    { key: 'status', label: 'Status', render: ({ status }) => <Badge tone={memberStatus[status]}>{status}</Badge> },
  ]

  return <section className="stack">
    <PageHeader title={zone ? "Committees" : "My Committee"} description={term ? `${term.name} · ${term.status}` : 'View current and previous committees.'}
      actions={<>
        {term?.status === 'active' && scope.id && <Button icon={Plus} to={scopeLink('/committees/new', scope)}>Add member</Button>}
        {options.active_term && scope.id && options.terms.some((item) => ['closed', 'archived'].includes(item.status)) &&
          <Button icon={Copy} tone="secondary" to={scopeLink('/committees/transition', scope)}>Copy from previous term</Button>}
        {zone && <><Button icon={Settings} tone="secondary" to="/committees/terms">Terms</Button><Button tone="secondary" to="/committees/designations">Designations</Button></>}
      </>} />
    {zone && <Card><OrganizationSelect scope={scope} organizations={organizations.data} onChange={(next) => {
      setScope(next)
      setFilters((previous) => ({ ...previous, page: 1 }))
    }} /></Card>}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField name="search" label="Search members" placeholder="Name, phone or email" maxLength={150} />
      <Select label="Committee term" name="term" defaultValue={filters.term}>
        <option value="">Active term</option>
        {options.terms.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.status}</option>)}
      </Select>
      <Select label="Designation" name="designation">
        <option value="">All designations</option>{options.designations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
      <Select label="Wing" name="wing">
        <option value="">All wings</option>{options.wings.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
      <Select label="Status" name="status"><option value="">All statuses</option>
        {Object.keys(memberStatus).map((value) => <option key={value} value={value}>{value}</option>)}</Select>
      <Select label="Sort by" name="sort"><option value="designation">Designation order</option><option value="name">Name A–Z</option>
        <option value="-name">Name Z–A</option><option value="-joined">Recently joined</option><option value="joined">Earliest joined</option></Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    {term && <div className="actions" aria-label="Directory view">
      <Button icon={LayoutGrid} tone={mode === 'cards' ? 'primary' : 'secondary'} aria-pressed={mode === 'cards'} onClick={() => setMode('cards')}>Cards</Button>
      <Button icon={List} tone={mode === 'table' ? 'primary' : 'secondary'} aria-pressed={mode === 'table'} onClick={() => setMode('table')}>Table</Button>
    </div>}
    {!term && <EmptyState title="Select a committee term" description="There is no active term. Use the term filter to view previous committees." />}
    {!scope.id && <Alert tone="warning">Select an organization to view its committee.</Alert>}
    {term && scope.id && !data && !error && <Skeleton label="Loading committee members…" />}
    {error && <CommitteeError error={error} retry={() => filters.page === 1 ? reload() : setFilters((previous) => ({ ...previous, page: 1 }))} />}
    {data?.results.length === 0 && <EmptyState title="No matching committee members" />}
    {data?.results.length > 0 && <>
      {mode === 'cards' ? Array.from(groups).map(([title, members]) => <section className="stack" key={title}>
        <SectionHeader title={title} />
        <div className="committee-cards">{members.map((member) => <Card key={member.id} className="stack">
          <div className="profile-card"><Avatar name={member.full_name} src={member.photo_url} /><div>
            <strong>{member.full_name}</strong><p className="muted">{member.organization.name}</p>
          </div></div>
          <div className="actions">{member.positions.map((position) =>
            <Badge key={position.id} tone={position.is_primary ? 'success' : 'neutral'}>{position.designation_label}{position.wing_label ? ` · ${position.wing_label}` : ''}</Badge>)}</div>
          <p className="muted">{member.mobile}{member.email ? ` · ${member.email}` : ''}</p>
          <div className="actions"><Badge tone={memberStatus[member.status]}>{member.status}</Badge>
            <Button icon={ArrowRight} to={memberLink(member.id)} tone="quiet">View member</Button></div>
        </Card>)}</div>
      </section>) : <Card className="directory"><DataTable columns={columns} rows={data.results} label="Committee members" /></Card>}
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
    </>}
  </section>
}
