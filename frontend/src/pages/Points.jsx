import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { activityLink } from '../components/ActivityParts'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { EventError } from '../components/EventParts'
import { LedgerSummary, PointsAmount, TransactionActions, TransactionDate, TransactionDetails, TransactionType } from '../components/points/LedgerPresentation'
import { PointsChoice } from '../components/points/PointsChoices'
import { Button, Card, DataTable, DateRange, EmptyState, FilterBar, OptionList, PageHeader, Pagination, SectionHeader, Select, Skeleton, TextLink } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { ledgerRoot, organizationKinds, queryValues, transactionKinds, transactionLink } from '../lib/points'
import { useListOrigin } from '../lib/navigation'
import { useData } from '../lib/useData'

export { PointsAdjustmentPage } from './PointsAdjustment'

const endpoint = 'points/options/'
const sorts = { '-created_at': 'Newest first', created_at: 'Oldest first', '-amount': 'Most points', amount: 'Fewest points' }
const dimensions = [
  ['reporting_year', 'Reporting year', 'years'], ['wing', 'Wing', 'wings'],
  ['activity', 'Related activity', 'activities'], ['event', 'Assigned event', 'events'],
]

function LedgerFilters({ values, zone }) {
  const { data: options, error, reload } = useData(endpoint)
  const [kind, setKind] = useState(values.organization_type || (values.unit && !values.cluster ? 'unit' : values.cluster && !values.unit ? 'cluster' : ''))
  return <>
    {error && <EventError {...{ error }} retry={reload} />}
    <Select name="kind" label="Transaction type" defaultValue={values.kind}>
      <option value="">All types</option><OptionList entries={transactionKinds} />
    </Select>
    {zone && <>
      <Select name="organization_type" label="Organization type" value={kind} onChange={(event) => setKind(event.target.value)}>
        <option value="">Both types</option><OptionList entries={organizationKinds} />
      </Select>
      {kind && <PointsChoice key={kind} name={kind} lookup={kind + 's'} label={organizationKinds[kind]} initial={values[kind]} {...{ endpoint, options }} />}
    </>}
    {dimensions.map(([name, label, lookup]) => <PointsChoice key={name} {...{ name, label, lookup, options, endpoint }} initial={values[name]} />)}
    <DateRange label="Posting dates" from={{ name: 'from', defaultValue: values.from }} through={{ name: 'through', defaultValue: values.through }} />
    <Select name="sort" label="Sort by" defaultValue={values.sort}>
      <option value="">Default order</option><OptionList entries={sorts} />
    </Select>
    <Button type="submit" tone="secondary">Apply filters</Button>
  </>
}

function LedgerTable({ data, zone, timezone, overview, filtered, page, changePage }) {
  const rows = overview ? data.results.slice(0, 5) : data.results
  const root = ledgerRoot(zone)
  const columns = [
    { key: 'reference', label: zone ? 'Organization and transaction' : 'Transaction', rowHeader: true, render: (row) => <div className="stack compact-stack">
      <TextLink to={transactionLink(row.id, zone)}>{zone ? row.organization_name : transactionKinds[row.kind] || row.kind_label}</TextLink>
      {zone && <small className="muted">{organizationKinds[row.organization_type]} · <TransactionType {...{ row }} /></small>}
      {!zone && row.reversed && <small className="muted">Reversed</small>}
    </div> },
    { key: 'amount', label: 'Points', numeric: true, render: (row) => <strong><PointsAmount value={row.amount} signed /></strong> },
    { key: 'created_at', label: 'Posted', render: (row) => <TransactionDate value={row.created_at} {...{ timezone }} /> },
    { key: 'reason', label: 'Reason', render: (row) => <div className="ledger-reason">
      {row.reason || '—'}{row.activity && <small><TextLink to={activityLink(row.activity, zone)}>{row.event_title || 'View activity'}</TextLink></small>}
    </div> },
    { key: 'actions', label: 'Actions', render: (row) => <TransactionActions {...{ row, zone }} /> },
  ]
  if (!rows.length) return <EmptyState title={filtered ? 'No matching transactions' : data.count > 0 ? 'No transactions on this page' : 'No transactions yet'}
    action={filtered ? <Button to={root + '?view=transactions'} tone="outline">Clear filters</Button>
      : page > 1 && <Button tone="outline" onClick={() => changePage(1)}>Return to first page</Button>} />
  return <Card className="directory ledger-directory">
    <DataTable {...{ columns, rows }} label="Points transactions" />
    {!overview && <Pagination {...data} {...{ page }} onChange={changePage} />}
  </Card>
}

export function PointsPage({ zone = false }) {
  const origin = useListOrigin()
  const { timezone } = useBranding()
  const { user } = useAuth()
  const root = ledgerRoot(zone)
  const defaults = {
    search: '', reporting_year: '', wing: '', kind: '', activity: '', event: '', from: '', through: '',
    sort: '', ...(zone && { organization_type: '', cluster: '', unit: '' }), page: 1,
  }
  const { values, update, clear } = useDirectoryQuery(defaults)
  const [query] = useSearchParams()
  const transaction = query.get('transaction')
  const filtered = Object.entries(values).some(([key, value]) => key !== 'page' && value)
  const overview = query.get('view') !== 'transactions' && !filtered && values.page === 1 && !transaction
  const { data, error, reload } = useData('points/?' + queryValues(transaction ? { ...values, transaction, page: 1 } : {
    ...values, ...(overview && { page: 1 }),
  }), { delay: values.search.trim() && !transaction ? 250 : 0 })
  const chips = [
    ['reporting_year', 'Reporting year', values.reporting_year === 'unassigned' ? 'Unassigned' : values.reporting_year && 'Selected'],
    ['wing', 'Wing', values.wing === 'general' ? 'General' : values.wing && 'Selected'],
    ['kind', 'Type', transactionKinds[values.kind]], ['activity', 'Activity', values.activity && 'Selected'],
    ['event', 'Event', values.event && 'Selected'], ['from', 'Posted from', values.from], ['through', 'Through', values.through],
    ['sort', 'Sort', sorts[values.sort]], ['organization_type', 'Organization type', organizationKinds[values.organization_type]],
    ['cluster', 'Cluster', values.cluster && 'Selected'], ['unit', 'Unit', values.unit && 'Selected'],
  ].filter(([, , value]) => value).map(([key, label, value]) => ({ key, label, value }))
  const selectedOwner = zone && data?.organization
  const orgId = selectedOwner && values[selectedOwner.kind]
  const adjust = orgId ? '/points/adjust?' + queryValues({ organization_type: selectedOwner.kind, organization: orgId }) : '/points/adjust'
  const pageTitle = transaction ? 'Points transaction' : selectedOwner ? `${selectedOwner.name} points`
    : zone ? overview ? 'Points overview' : 'Points transactions' : overview ? 'My points' : 'My transactions'
  return <section className="stack points-workspace">
    <PageHeader title={pageTitle} description={!zone && !transaction ? user.organization.name : undefined}
      actions={transaction ? undefined : zone ? <Button to={adjust} state={origin} state={orgId ? { owner: selectedOwner.name } : undefined} icon={Plus}>Post adjustment</Button>
        : <Button tone="outline" to="/rankings">View ranking</Button>} />
    {!transaction && <div className="stack">
      {!overview && <DirectorySearch label="Search transactions" placeholder="Organization, activity or reason" value={values.search}
        onSearch={(search) => update({ search, page: 1 })} />}
      <FilterBar label="Points filters" mobileSheet collapsible activeFilters={chips} onClear={clear} onSubmit={(event) => {
        event.preventDefault()
        update({ ...defaults, search: values.search, ...Object.fromEntries(new FormData(event.currentTarget)) })
      }}><LedgerFilters {...{ values, zone }} /></FilterBar>
    </div>}
    {error && <EventError {...{ error }} retry={() => values.page === 1 || transaction ? reload() : update({ page: 1 })} />}
    {!data && !error && <Skeleton label={transaction ? 'Loading transaction…' : 'Loading points…'} />}
    {data && (transaction ? (data.results[0] ? <TransactionDetails row={data.results[0]} {...{ zone, timezone }} />
      : <EmptyState title="Transaction unavailable" action={<Button to={root + '?view=transactions'}>Transaction history</Button>} />) : <>
      <section className="stack compact-stack">
        <SectionHeader title={overview ? 'Ledger totals' : 'Matching totals'} description={overview ? 'Across all reporting years' : 'Across all transactions matching the current filters'} />
        <LedgerSummary summary={data.summary} />
      </section>
      {overview && <SectionHeader title="Recent transactions" actions={<Button tone="outline" to={root + '?view=transactions'}>All transactions</Button>} />}
      <LedgerTable {...{ data, zone, timezone, overview, filtered }} page={values.page} changePage={(page) => update({ page })} />
    </>)}
  </section>
}
