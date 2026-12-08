import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Navigate, Outlet, useParams } from 'react-router'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { FormError } from '../components/AuthForm'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { BackLink, Button, Card, DataTable, EmptyState, ErrorState, FilterBar, OptionList, PageContainer, PageHeader, Pagination, SectionHeader, Select, Skeleton, StatusIndicator, TextLink } from '../components/ui'
import { configApi, configLink, lateModes, pointModes, requestFields, sections, settingLabels, statusText } from '../lib/activityConfiguration'
import { formatPortalDate, useBranding } from '../lib/branding'
import { localDate } from '../lib/events'
import { apiRequest } from '../lib/api'
import { useEditorOrigin, useListOrigin } from '../lib/navigation'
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
  return <Outlet />
}

export function ActivityConfigListPage() {
  const { section } = useParams()
  return <ConfigList key={section} section={section} />
}

function ConfigList({ section }) {
  const meta = sections[section]
  const origin = useListOrigin()
  const wing = section === 'wings'
  const { values, update, clear } = useDirectoryQuery({ search: '', ...(wing && { status: '' }), page: 1 })
  const { data, error, reload, refreshing } = useData(configApi(section) + '?' + new URLSearchParams(values), {
    delay: values.search ? 300 : 0, keepOnReload: true,
  })
  const columns = [
    { key: 'name', label: 'Name', rowHeader: true, render: (record) => <TextLink
      to={configLink(section, `/${record.id}`)} state={origin}>{record.name}</TextLink> },
    ...(wing ? [
      { key: 'status', label: 'Status', render: (row) => <StatusIndicator status={row.status} /> },
      { key: 'display_order', label: 'Display order' },
    ] : [
      { key: 'start_date', label: 'Start', render: (row) => <time dateTime={row.start_date}>{formatPortalDate(row.start_date)}</time> },
      { key: 'end_date', label: 'End', render: (row) => <time dateTime={row.end_date}>{formatPortalDate(row.end_date)}</time> },
      { key: 'current', label: 'Current year', render: (row) => data?.current_year === row.id ? 'Current' : '—' },
    ]),
  ]
  const active = Boolean(values.search || values.status)
  return <PageContainer as="section" className="stack office-workspace">
    <PageHeader title={meta.title} actions={<><BackLink to="/settings" className="desktop-back-action">Settings</BackLink>
      <Button icon={Plus} to={configLink(section, '/new')} state={origin}>New {meta.noun}</Button></>} />
    <div className="stack compact-stack">
      <DirectorySearch label={`Search ${meta.title.toLowerCase()}`} value={values.search}
        onSearch={(search) => update({ search, page: 1 })} />
      {wing && <FilterBar mobileSheet collapsible label="Wing filters"
        activeFilters={values.status ? [{ key: 'status', label: 'Status', value: statusText[values.status] || values.status }] : []}
        onClear={() => update({ status: '', page: 1 })} onSubmit={(event) => {
          event.preventDefault()
          update({ status: new FormData(event.currentTarget).get('status'), page: 1 })
        }}>
        <Select name="status" label="Status" defaultValue={values.status}>
          <option value="">All statuses</option><OptionList entries={statusText} />
        </Select>
        <Button type="submit">Apply filter</Button>
      </FilterBar>}
    </div>
    {error && <ConfigError {...{ error, reload }} />}
    {!data && !error && <Skeleton label={`Loading ${meta.title.toLowerCase()}…`} />}
    {data?.results.length === 0 && <EmptyState title={active ? 'No matching records' : `No ${meta.title.toLowerCase()} yet`}
      action={active && <Button tone="outline" onClick={clear}>Reset filters</Button>} />}
    {data?.results.length > 0 && <Card className="directory">
      <DataTable {...{ columns }} rows={data.results} label={meta.title} loading={refreshing} />
      <Pagination {...data} page={values.page} onChange={(page) => update({ page })} />
    </Card>}
  </PageContainer>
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
  const editorOrigin = useEditorOrigin()
  const { section, id } = useParams()
  const { data, error, reload } = useData(configApi(section, id))
  const [action, setAction] = useState(null)
  const [failure, setFailure] = useState(null)
  const { submit, busy } = useSubmission()
  const toast = useToast()
  const { timezone } = useBranding()
  if (error) return <ConfigError {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading record…" />
  const wing = section === 'wings'
  const today = localDate(Date.now(), timezone)
  const fields = wing ? [['Display order', data.display_order]]
    : [['Start date', data.start_date], ['End date', data.end_date]]
  const yearStatus = today < data.start_date ? 'Upcoming' : today > data.end_date ? 'Ended' : 'Current'
  const choices = wing ? actions[data.status] ?? [] : []
  const consequences = {
    activate: 'The Wing becomes available for new activity selection.',
    deactivate: 'Existing records keep their Wing. The Wing is removed from active choices.',
    archive: 'Existing records keep their Wing. The archived Wing becomes read-only.',
  }
  function changeStatus() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(configApi(section, id), { method: 'PATCH', body: { action } })
        setAction(null); reload(); toast({ message: 'Wing status updated.' })
      } catch (exception) { setFailure(exception) }
    })
  }
  return <PageContainer as="section" width="form" className="stack office-workspace">
    <PageHeader title={data.name} actions={<>
      <BackLink to={configLink(section)} className="desktop-back-action">{sections[section].title}</BackLink>
      {data.status !== 'archived' && <Button to={configLink(section, `/${id}/edit`)} state={editorOrigin} icon={Pencil}>Edit</Button>}
    </>} secondaryActions={choices.length > 0 && ((close) => choices.map((value) =>
      <Button key={value} tone={value === 'archive' ? 'danger' : 'quiet'} onClick={() => { close(); setAction(value) }}>{actionText[value]}</Button>
    ))} />
    <Card className="stack">
      <SectionHeader title={wing ? 'Wing details' : 'Year dates'} actions={wing ? <StatusIndicator status={data.status} /> : <strong>{yearStatus}</strong>} />
      <dl className="detail-grid">{fields.map(([name, value]) => <div key={name}><dt>{name}</dt>
        <dd>{wing ? value : <time dateTime={value}>{formatPortalDate(value)}</time>}</dd></div>)}</dl>
    </Card>
    {action && <ConfirmDialog title={`${actionText[action]} ${data.name}?`} description={consequences[action]}
      confirmLabel={actionText[action]} destructive={action === 'archive'} busy={busy}
      onConfirm={changeStatus} onClose={() => { setAction(null); setFailure(null) }}><FormError error={failure} /></ConfirmDialog>}
  </PageContainer>
}
