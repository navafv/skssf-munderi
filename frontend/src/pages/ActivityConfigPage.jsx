import { LinkTabs, OptionList } from '../components/ui'
import { ArrowLeft, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Navigate, Outlet, useParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Badge, Button, Card, DataTable, EmptyState, ErrorState, FilterBar, ImagePreview, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton } from '../components/ui'
import { activityTypes, configApi, configLink, isPolicy, lateModes, periodTypes, pointModes, requestFields, scopes, sections, settingLabels, stateOf, statusText, statusTone } from '../lib/activityConfiguration'
import { apiRequest } from '../lib/api'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'

const actions = { active: ['deactivate', 'archive'], inactive: ['activate', 'archive'], open: ['close'], closed: ['archive'], archived: [] }
const actionText = { activate: 'Activate', deactivate: 'Deactivate', close: 'Close', archive: 'Archive' }
const actionDescriptions = {
  activate: 'This configuration will be available for new activity.',
  deactivate: 'This configuration will no longer be offered for new activity. Existing references will remain.',
  close: 'The reporting period will become read-only.',
  archive: 'This record and its historical references will remain available for review.',
}

export function statusOptions(policy, period) {
  return policy ? ['active', 'inactive'] : period ? ['open', 'closed', 'archived'] : ['active', 'inactive', 'archived']
}

export function ConfigError({ error, reload }) {
  return <ErrorState description={error.message} action={<Button tone="secondary" onClick={reload}>Try again</Button>} />
}

export function ActivityConfigurationLayout() {
  const { section } = useParams()
  if (!Object.hasOwn(sections, section)) return <Navigate to={configLink('wings')} replace />
  return <section className="stack">
    <LinkTabs label="Activity configuration sections" current={section}
      items={Object.entries(sections).map(([id, item]) => ({ id, label: item.title, to: configLink(id) }))} />
    <Outlet />
  </section>
}

function StateBadge({ state }) {
  return <Badge tone={statusTone[state]}>{statusText[state]}</Badge>
}

function scopeLabel(record) {
  const name = record.wing_name || record.category_name
  return name ? `${scopes[record.scope]} · ${name}` : scopes[record.scope]
}

export function ActivityConfigListPage() {
  const { section } = useParams()
  return <ConfigList key={section} section={section} />
}

function ConfigList({ section }) {
  const meta = sections[section]
  const policy = isPolicy(section)
  const period = section === 'periods'
  const options = useData(period ? 'activity-config/options/?families=terms' : null)
  const [filters, setFilters] = useState({ page: 1 })
  const { data, error, reload } = useData(configApi(section) + '?' + new URLSearchParams(filters))
  const columns = [
    { key: 'name', label: 'Name', rowHeader: true, render: (record) => <Button tone="quiet"
      to={configLink(section, `/${record.id}`)}>{record.name}</Button> },
    ...(policy ? [
      { key: 'activity_type', label: 'Activity type', render: (record) => activityTypes[record.activity_type] },
      { key: 'scope', label: 'Scope', render: scopeLabel },
      { key: 'version', label: 'Revision' },
    ] : period ? [
      { key: 'term_name', label: 'Committee term' },
      { key: 'period_type', label: 'Type', render: (record) => periodTypes[record.period_type] },
      { key: 'dates', label: 'Dates', render: (record) => `${record.start_date} to ${record.end_date}` },
    ] : [{ key: 'code', label: 'Code' }, { key: 'display_order', label: 'Display order' }]),
    { key: 'status', label: 'Status', render: (record) => <StateBadge state={stateOf(record, policy)} /> },
  ]

  return <section className="stack">
    <PageHeader title={meta.title} description={meta.description}
      actions={<Button icon={Plus} to={configLink(section, '/new')}>Create {meta.noun}</Button>} />
    {options.error && <ConfigError error={options.error} reload={options.reload} />}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField name="search" label={`Search ${meta.title.toLowerCase()}`} maxLength={150} />
      <Select label="Status" name="status"><option value="">All statuses</option>
        {statusOptions(policy, period).map((state) => <option value={state} key={state}>{statusText[state]}</option>)}</Select>
      {policy ? <>
        <Select label="Activity type" name="activity_type"><option value="">All activity types</option><OptionList entries={activityTypes} /></Select>
        {section === 'scoring' && <Select label="Scope" name="scope"><option value="">All scopes</option><OptionList entries={scopes} /></Select>}
      </> : <>
        {period && <>
          <Select label="Committee term" name="term"><option value="">All terms</option>
            {options.data?.terms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
          <Select label="Period type" name="period_type"><option value="">All period types</option><OptionList entries={periodTypes} /></Select>
        </>}
        <Select label="Sort by" name="sort">
          <option value="">{period ? 'Latest period first' : 'Display order'}</option>
          <option value="name">Name A–Z</option><option value="-name">Name Z–A</option>
          <option value={period ? 'start_date' : 'code'}>{period ? 'Earliest period first' : 'Code'}</option>
          <option value="-updated_at">Recently edited</option>
        </Select>
      </>}
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    {error && <ConfigError error={error} reload={() => filters.page === 1 ? reload() : setFilters((current) => ({ ...current, page: 1 }))} />}
    {!data && !error && <Skeleton label="Loading configuration…" />}
    {data?.results.length === 0 && <EmptyState title="No matching configuration" description="Try a different search or filter." />}
    {data?.results.length > 0 && <Card className="directory">
      <DataTable {...{ columns }} rows={data.results} label={meta.title} />
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
    </Card>}
  </section>
}

export function SettingsDetails({ settings, latePolicyApplicable = true }) {
  return <dl className="detail-grid">
    {!latePolicyApplicable && <div><dt>Submission deadline</dt><dd>Independent activities have no submission deadline.</dd></div>}
    {Object.entries(settingLabels).filter(([key]) => settings[key] !== undefined &&
      (latePolicyApplicable || !['late_policy', 'grace_days'].includes(key))).map(([key, label]) => {
      const value = settings[key]
      let formatted = value ?? '—'
      if (typeof value === 'boolean') formatted = key in requestFields ? value ? 'Required' : 'Optional' : value ? 'Yes' : 'No'
      if (key === 'mode') formatted = pointModes[value] ?? '—'
      if (key === 'late_policy') formatted = lateModes[value]
      return <div key={key}><dt>{label}</dt><dd>{formatted}</dd></div>
    })}
  </dl>
}

function PolicyHistory({ section, id }) {
  const { timezone } = useBranding()
  const [page, setPage] = useState(1)
  const { data, error, reload } = useData(`${configApi(section, id)}revisions/?page=${page}`)
  return <Card className="stack">
    <SectionHeader title="Revision history" description="Every saved revision retains its settings." />
    {error && <ConfigError {...{ error, reload }} />}
    {!data && !error && <Skeleton label="Loading revisions…" />}
    {data?.results.map((revision) => <details className="config-revision" key={revision.id}>
      <summary>Revision {revision.version} · {revision.name} · {revision.is_active ? 'Active' : 'Inactive'}</summary>
      <p className="muted">{formatActivityTime(revision.created_at, timezone)}</p>
      <SettingsDetails settings={revision.settings} latePolicyApplicable={revision.late_policy_applicable} />
    </details>)}
    {data && <Pagination {...data} page={page} onChange={setPage} />}
  </Card>
}

export function ActivityConfigDetailPage() {
  const { section, id } = useParams()
  return <ConfigDetail key={`${section}-${id}`} {...{ section, id }} />
}

function ConfigDetail({ section, id }) {
  const toast = useToast()
  const [action, setAction] = useState(null)
  const [failure, setFailure] = useState(null)
  const { busy, submit } = useSubmission()
  const { data, error, reload } = useData(configApi(section, id))
  if (error) return <ConfigError {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading configuration detail…" />
  const policy = isPolicy(section)
  const period = section === 'periods'
  const state = stateOf(data, policy)
  const editable = policy || (period ? state === 'open' : state !== 'archived')
  const fields = policy ? [
    ['Activity type', activityTypes[data.activity_type]], ['Scope', scopeLabel(data)], ['Current revision', data.version],
  ] : period ? [
    ['Committee term', data.term_name], ['Period type', periodTypes[data.period_type]],
    ['Start date', data.start_date], ['End date', data.end_date],
  ] : [['Code', data.code], ['Colour', data.color || 'Unspecified'], ['Display order', data.display_order]]

  function changeStatus() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(`${configApi(section, id)}status/${action}/`, { method: 'POST' })
        setAction(null); reload(); toast({ message: 'Configuration status updated.' })
      } catch (exception) { setFailure(exception) }
    })
  }

  return <section className="stack">
    <PageHeader title={data.name} description={sections[section].title} actions={<>
      <Button to={configLink(section)} tone="secondary" icon={ArrowLeft}>Back to list</Button>
      {editable && <Button to={configLink(section, `/${id}/edit`)} icon={Pencil}>{policy ? 'Create revision' : 'Edit'}</Button>}
    </>} />
    <Card className="stack">
      <SectionHeader title={policy ? 'Current default' : 'Configuration details'} actions={<StateBadge {...{ state }} />} />
      {policy && !data.scope_available && <Alert tone="warning">This wing or category is inactive. The policy remains in revision history and is skipped when resolving new activity.</Alert>}
      {data.description && <p className="preserve-lines">{data.description}</p>}
      {data.logo_url && <div className="organization-logo"><ImagePreview src={data.logo_url} alt={`${data.name} logo`} /></div>}
      <dl className="detail-grid">{fields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {policy ? <SettingsDetails settings={data.settings} latePolicyApplicable={data.late_policy_applicable} /> : <div className="actions">
        {actions[state].map((value) => <Button key={value} tone={value === 'archive' ? 'danger' : 'secondary'}
          onClick={() => { setFailure(null); setAction(value) }}>{actionText[value]}</Button>)}
      </div>}
    </Card>
    {policy && <PolicyHistory {...{ section, id }} />}
    {action && <ConfirmDialog title={`${actionText[action]} ${data.name}?`} description={actionDescriptions[action]}
      confirmLabel={actionText[action]} destructive={action !== 'activate'} busy={busy}
      onConfirm={changeStatus} onClose={() => { setAction(null); setFailure(null) }}>
      <FormError error={failure} />
    </ConfirmDialog>}
  </section>
}
