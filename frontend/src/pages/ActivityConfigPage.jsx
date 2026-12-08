import { ArrowLeft, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Navigate, Outlet, useParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, FilterBar, LinkTabs, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton } from '../components/ui'
import { configApi, configLink, lateModes, pointModes, requestFields, sections, settingLabels, statusText, statusTone } from '../lib/activityConfiguration'
import { apiRequest } from '../lib/api'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'

const actions = { active: ['deactivate', 'archive'], inactive: ['activate', 'archive'], archived: [] }
const actionText = { activate: 'Activate', deactivate: 'Deactivate', archive: 'Archive' }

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

export function ActivityConfigListPage() {
  const { section } = useParams()
  return <ConfigList key={section} section={section} />
}

function ConfigList({ section }) {
  const meta = sections[section]
  const wing = section === 'wings'
  const [filters, setFilters] = useState({ page: 1 })
  const { data, error, reload } = useData(configApi(section) + '?' + new URLSearchParams(filters))
  const columns = [
    { key: 'name', label: 'Name', rowHeader: true, render: (record) => <Button tone="quiet"
      to={configLink(section, `/${record.id}`)}>{record.name}</Button> },
    ...(wing ? [
      { key: 'status', label: 'Status', render: (row) => <StateBadge state={row.status} /> },
      { key: 'display_order', label: 'Display order' },
    ] : [{ key: 'start_date', label: 'Start' }, { key: 'end_date', label: 'End' }]),
  ]
  return <section className="stack">
    <PageHeader title={meta.title} actions={<Button icon={Plus} to={configLink(section, '/new')}>Create {meta.noun}</Button>} />
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField name="search" label={`Search ${meta.title.toLowerCase()}`} maxLength={150} />
      {wing && <Select label="Status" name="status"><option value="">All statuses</option>
        {Object.entries(statusText).map(([state, label]) => <option value={state} key={state}>{label}</option>)}</Select>}
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    {error && <ConfigError {...{ error, reload }} />}
    {!data && !error && <Skeleton label="Loading configuration…" />}
    {data?.results.length === 0 && <EmptyState title="No matching records" />}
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

export function ActivityConfigDetailPage() {
  const { section, id } = useParams()
  const { data, error, reload } = useData(configApi(section, id))
  const [action, setAction] = useState(null)
  const [failure, setFailure] = useState(null)
  const { submit, busy } = useSubmission()
  const toast = useToast()
  if (error) return <ConfigError {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading record…" />
  const wing = section === 'wings'
  const fields = wing ? [['Display order', data.display_order]]
    : [['Start date', data.start_date], ['End date', data.end_date]]
  function changeStatus() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(`${configApi(section, id)}status/${action}/`, { method: 'POST' })
        setAction(null); reload(); toast({ message: 'Wing status updated.' })
      } catch (exception) { setFailure(exception) }
    })
  }
  return <section className="stack">
    <PageHeader title={data.name} description={sections[section].title} actions={<>
      <Button to={configLink(section)} tone="secondary" icon={ArrowLeft}>Back to list</Button>
      {data.status !== 'archived' && <Button to={configLink(section, `/${id}/edit`)} icon={Pencil}>Edit</Button>}
    </>} />
    <Card className="stack">
      <SectionHeader title="Details" actions={wing && <StateBadge state={data.status} />} />
      <dl className="detail-grid">{fields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {wing && <div className="actions">{actions[data.status].map((value) =>
        <Button key={value} tone={value === 'archive' ? 'danger' : 'secondary'} onClick={() => setAction(value)}>{actionText[value]}</Button>)}</div>}
    </Card>
    {action && <ConfirmDialog title={`${actionText[action]} ${data.name}?`} confirmLabel={actionText[action]} busy={busy}
      onConfirm={changeStatus} onClose={() => { setAction(null); setFailure(null) }}><FormError error={failure} /></ConfirmDialog>}
  </section>
}
