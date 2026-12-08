import { AnalyticsPage } from "./Analytics"
import { ArrowLeft, Building2, Pencil, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Button, Card, DataTable, EmptyState, ErrorState, FilterBar, Input, LinkTabs, Loading, PageHeader, Pagination, SearchField, SearchableSelect, SectionHeader, Select, Skeleton, StatusIndicator, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { AccountsPage } from './AccountsPage'
import { ActivityPage } from './ActivityPage'

const labels = { cluster: 'Cluster', unit: 'Unit' }
const statuses = ['active', 'suspended', 'archived']
const actionLabels = { activate: 'Activate', suspend: 'Suspend', archive: 'Archive', restore: 'Restore' }
const apiRoot = (kind) => `organizations/${kind}/`
const routeRoot = (kind) => `/${kind}s`

function Failure({ error, reload }) {
  return <ErrorState description={error.message} action={<Button tone="secondary" onClick={reload}>Try again</Button>} />
}

function ClusterPicker({ value, onChange, selectedName, activeOnly, required, name = 'cluster' }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [picked, setPicked] = useState(null)
  const { data, error, reload } = useData(apiRoot('cluster') + '?' + new URLSearchParams({
    search, page, ...(activeOnly ? { status: 'active' } : {}),
  }), { delay: search ? 250 : 0 })
  const options = data?.results ?? []
  const searchProps = { label: 'Find a Cluster', placeholder: 'Search by name or code', value: search,
    onChange: (event) => { setSearch(event.target.value); setPage(1) } }
  return <SearchableSelect search={searchProps} label={required ? 'Parent Cluster' : 'Cluster filter'}
    {...{ name, required, value }} onChange={(event) => {
      const next = event.target.value
      const record = options.find((item) => String(item.id) === next)
      if (record) setPicked({ id: next, name: record.name })
      onChange(next)
    }} footer={<>
      {!data && !error && <Loading label="Finding Clusters…" />}
      {error && <Alert tone="danger" action={<Button tone="quiet" onClick={() => page === 1 ? reload() : setPage(1)}>Retry</Button>}>{error.message}</Alert>}
      {data?.count === 0 && <p className="muted">No matching Clusters.</p>}
      {(data?.previous || data?.next) && <Pagination {...data} {...{ page }} onChange={setPage} />}
    </>}>
    <option value="">{required ? 'Select a Cluster' : 'All Clusters'}</option>
    {value && !options.some((item) => String(item.id) === String(value)) && <option value={value}>
      {(picked?.id === String(value) && picked.name) || selectedName || 'Cluster #' + value}
    </option>}
    {options.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}
  </SearchableSelect>
}

function OrganizationDirectory({ kind, cluster, clusterName, embedded }) {
  const label = labels[kind]
  const base = routeRoot(kind)
  const [parent, setParent] = useState('')
  const [filters, setFilters] = useState({ search: '', status: '', sort: 'name', page: 1 })
  const { data, error, reload } = useData(apiRoot(kind) + '?' + new URLSearchParams({ ...filters, ...(cluster ? { cluster } : {}) }))
  const columns = [
    { key: 'name', label, rowHeader: true, render: (item) => <Button tone="quiet" to={`${base}/${item.id}`}>{item.name}</Button> },
    { key: 'code', label: 'Code' },
    ...(kind === 'unit' && !cluster ? [{ key: 'cluster_name', label: 'Parent Cluster' }] : []),
    { key: 'status', label: 'Status', render: (item) => <><StatusIndicator status={item.status} />
      {item.status === 'active' && item.cluster_status && item.cluster_status !== 'active' && <small>Blocked by parent Cluster</small>}</> },
  ]
  const create = <Button to={`${base}/new${cluster ? `?cluster=${cluster}` : ''}`} icon={Plus}>Create {label}</Button>
  return <section className="stack">
    {cluster ? <SectionHeader title="Associated Units" description={clusterName} actions={create} /> : embedded ? <SectionHeader title={`${label}s`} actions={create} /> : <PageHeader title={`${label}s`} actions={create} />}
    {kind === 'unit' && !cluster && <Card><ClusterPicker value={parent} onChange={(value) => {
      setParent(value)
      setFilters((previous) => ({ ...previous, cluster: value, page: 1 }))
    }} /></Card>}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), ...(parent ? { cluster: parent } : {}), page: 1 })
    }}>
      <SearchField name="search" placeholder={`Search ${label.toLowerCase()}s`} maxLength={150} />
      <Select label="Status" name="status"><option value="">All statuses</option>{statuses.map((value) =>
        <option value={value} key={value}>{value}</option>)}</Select>
      <Select label="Sort by" name="sort">
        <option value="name">Name A–Z</option><option value="-name">Name Z–A</option>
        <option value="code">Code A–Z</option><option value="-code">Code Z–A</option>
        <option value="-updated_at">Recently updated</option>
      </Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    {error && <Failure error={error} reload={() => filters.page === 1 ? reload() : setFilters((previous) => ({ ...previous, page: 1 }))} />}
    {!data && !error && <Skeleton label={`Loading ${label.toLowerCase()}s…`} />}
    {data?.results.length === 0 && <EmptyState title={`No ${label.toLowerCase()}s found`} />}
    {data?.results.length > 0 && <Card className="directory">
      <DataTable {...{ columns }} rows={data.results} label={`${label} directory`} />
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
    </Card>}
  </section>
}

export function OrganizationListPage({ kind, embedded }) {
  return <OrganizationDirectory key={kind} kind={kind} embedded={embedded} />
}

function ProfileCard({ record, own = false }) {
  return <Card className="stack">
    <SectionHeader title="Organizational information" actions={<StatusIndicator status={record.status} />} />
    {record.cluster_status && record.cluster_status !== 'active' && <Alert tone="warning">Access is blocked by the parent Cluster.</Alert>}
    <dl className="detail-grid">
      {[['Code', record.code],
        ...(own ? [['Organization type', labels[record.kind]]] : []),
        ...(own && record.parent_cluster_name ? [['Parent Cluster', record.parent_cluster_name]] : []),
        ...(!own && record.cluster_name ? [['Parent Cluster', <Button to={`/clusters/${record.cluster}`} tone="quiet">{record.cluster_name}</Button>]] : [])
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="preserve-lines">{value || 'Unspecified'}</dd></div>)}
    </dl>
  </Card>
}

export function OwnOrganizationPage({ embedded = false }) {
  const { user } = useAuth()
  const { data: settings, error, reload } = useData(user.role === 'zone' ? null : 'settings/')
  const data = settings?.profile
  if (user.role === 'zone') return <Navigate to="/settings" replace />
  if (error) return <Failure {...{ error, reload }} />
  return <section className="stack">{embedded ? <SectionHeader title={data?.name || 'My organization'} />
    : <PageHeader title={data?.name || 'My Organization'} description={data ? `${labels[data.kind]} · ${data.code}` : undefined} />}
    {data ? <ProfileCard record={data} own /> : <Skeleton label="Loading organization profile…" />}
  </section>
}

function Lifecycle({ path, record, kind, action, onClose, onSaved }) {
  const url = `${path}lifecycle/`
  const [failure, setFailure] = useState(null)
  const { data, error, reload } = useData(url + "?action=" + action)
  const { busy, submit } = useSubmission()
  const verb = actionLabels[action]
  const title = `${verb} ${record.name}?`
  const [reason, setReason] = useState('')
  const [saved, setSaved] = useState(false)
  const { confirm: discard } = useUnsaved(!saved && Boolean(reason))
  function confirm() {
    submit(async () => {
      setFailure(null)
      try { await apiRequest(url, { method: 'POST', body: { action, token: data.token, reason } }); setSaved(true); onSaved() }
      catch (exception) {
        setFailure(exception)
        if (exception.status === 409) reload()
      }
    })
  }
  return <ConfirmDialog {...{ title, busy }} onClose={() => discard(onClose)} onConfirm={confirm}
    description={action === 'restore' ? 'Restoration changes the record to suspended. Activate it separately to restore access.' :
      kind === 'cluster' ? 'Units keep their recorded statuses. Their access also depends on this Cluster being active.' :
        'Suspending or archiving this Unit revokes its active sessions.'}
    confirmLabel={verb} disabled={!data || !reason.trim()} destructive={action === 'archive' || action === 'suspend'}>
    <FormError error={failure || error} />
    <Textarea label="Reason" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
    {!data && !error && <Loading label="Checking affected organizations…" />}
    {data && <>
      <p className="muted">New status: {data.target_status}. Review all {data.affected.length} affected organizations.</p>
      <ul className="affected-list">{data.affected.map((item) =>
        <li key={`${item.kind}-${item.id}`}><strong>{item.name}</strong> <span className="muted">({item.code}, {labels[item.kind]})</span> <StatusIndicator status={item.status} /></li>)}</ul>
    </>}
  </ConfirmDialog>
}

export function OrganizationDetailPage({ kind }) {
  const { id } = useParams()
  return <OrganizationDetail key={`${kind}-${id}`} {...{ kind, id }} />
}

function OrganizationDetail({ kind, id }) {
  const [params] = useSearchParams()
  const [action, setAction] = useState(null)
  const toast = useToast()
  const path = `${apiRoot(kind)}${id}/`
  const base = routeRoot(kind)
  const { data, error, reload } = useData(path)
  const tabs = [['profile', 'Profile'], ...(kind === 'cluster' ? [['units', 'Units']] : []),
    ['accounts', 'Accounts'], ['history', 'History'], ['performance', 'Performance']]
  const requestedTab = params.get('tab')
  const tab = tabs.some(([key]) => key === requestedTab) ? requestedTab : 'profile'
  if (error) return <Failure {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading organization…" />
  const scope = { id, kind }
  const actions = data.lifecycle_actions ?? []
  return <section className="stack">
    <PageHeader title={data.name} description={`${labels[kind]} · ${data.code}`}
      actions={<><Button to={kind === 'cluster' ? '/organizations' : '/organizations?section=units'} tone="quiet" icon={ArrowLeft}>Directory</Button><Button to={`${base}/${id}/edit`} icon={Pencil}>Edit profile</Button></>} />
    <LinkTabs label="Organization details" current={tab} items={tabs.map(([id, label]) => ({ id, label, to: `?tab=${id}` }))} />
    {tab === 'performance' ? <AnalyticsPage zone scope={scope} /> : tab === 'accounts' ? <AccountsPage scope={{ ...scope, accountEligibility: data.account_eligibility }} /> : tab === 'history' ? <ActivityPage scope={scope} /> :
      tab === 'units' && kind === 'cluster' ? <OrganizationDirectory kind="unit" cluster={id} clusterName={data.name} /> : <>
        <ProfileCard record={data} />
        <Card className="stack">
          <SectionHeader title="Lifecycle" />
          {data.activation_unavailable_reason && <Alert tone="warning">{data.activation_unavailable_reason}</Alert>}
          <div className="actions">{actions.map((value) =>
            <Button key={value} tone={value === 'archive' ? 'danger' : 'secondary'} onClick={() => setAction(value)}>{actionLabels[value]}</Button>)}</div>
        </Card>
      </>}
    {action && <Lifecycle {...{ path, kind, action }} record={data} onClose={() => setAction(null)} onSaved={() => {
      setAction(null); reload(); toast({ message: 'Organization status updated.' })
    }} />}
  </section>
}

function ProfileForm({ kind, record = {}, path, initialCluster = '', embedded = false }) {
  const zone = kind === 'zone'
  const unit = kind === 'unit'
  const label = zone ? 'Zone profile' : labels[kind]
  const toast = useToast()
  const navigate = useNavigate()
  const { updateBrand } = useBranding()
  const { restore } = useAuth()
  const [error, setError] = useState(null)
  const [move, setMove] = useState(false)
  const [proposal, setProposal] = useState(null)
  const { busy, submit } = useSubmission()
  const [baseline, setBaseline] = useState(() => ({
    name: record.name ?? '',
    ...(unit ? { cluster: String(record.cluster ?? initialCluster) } : {}),
  }))
  const [draft, setDraft] = useState(baseline)
  const dirty = JSON.stringify(baseline) !== JSON.stringify(draft)
  const { dialog } = useUnsaved(dirty)
  const cancelUrl = zone ? '/dashboard' : record.id ? `${routeRoot(kind)}/${record.id}` : routeRoot(kind)
  const editing = zone || Boolean(record.id)
  const update = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }))

  function save() {
    submit(async () => {
      setError(null)
      const body = Object.fromEntries(Object.entries(draft).filter(([key, value]) => !editing || baseline[key] !== value))
      try {
        const result = await apiRequest(path, { method: editing ? 'PATCH' : 'POST', body })
        setMove(false)
        setBaseline(draft)
        if (zone) {
          updateBrand(result)
          toast({ message: 'Zone profile saved.' })
          await restore(undefined, true)
        } else {
          // Permit the successful save redirect after the blocker sees the clean form.
          setProposal(`${routeRoot(kind)}/${result.id}`)
          toast({ message: `${label} saved.` })
        }
      } catch (exception) { setError(exception) }
    })
  }
  useEffect(() => { if (proposal) navigate(proposal, { replace: true }) }, [navigate, proposal])

  function submitForm(event) {
    event.preventDefault()
    if (proposal || busy || (editing && !dirty)) return
    if (record.id && unit && String(record.cluster) !== draft.cluster) setMove(true)
    else save()
  }

  return <section className="stack">
    {embedded ? <SectionHeader title={label} /> : <PageHeader title={zone ? label : `${record.id ? 'Edit' : 'Create'} ${label}`}
      actions={<Button to={cancelUrl} tone="quiet" icon={ArrowLeft}>{zone ? 'Dashboard' : 'Back'}</Button>} />}
    <Card>
      <form className="stack" onSubmit={submitForm}>
        <FormError error={error} />
        <Input label="Name" name="name" required maxLength={150} value={draft.name} onChange={(event) => update('name', event.target.value)} />
        {unit && <ClusterPicker required activeOnly value={draft.cluster} onChange={(value) => update('cluster', value)}
          selectedName={String(record.cluster) === draft.cluster ? record.cluster_name : undefined} />}
        <div className="actions"><Button type="submit" busy={busy} icon={Building2}
          disabled={editing && !dirty}>Save {zone ? 'profile' : label}</Button></div>
      </form>
    </Card>
    {move && <ConfirmDialog title={`Move ${record.name} to another Cluster?`}
      description={`The Unit will leave ${record.cluster_name}. Its accounts stay assigned to the Unit, and their existing sessions will be revoked.`}
      confirmLabel="Move Unit" busy={busy} onConfirm={save} onClose={() => setMove(false)}><FormError error={error} /></ConfirmDialog>}
    {dialog}
  </section>
}

export function OrganizationFormPage({ kind }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const path = id ? `${apiRoot(kind)}${id}/` : apiRoot(kind)
  const { data, error, reload } = useData(id ? path : null)
  if (error) return <Failure {...{ error, reload }} />
  if (id && !data) return <Skeleton label="Loading organization…" />
  return <ProfileForm key={`${kind}-${id}`} {...{ kind, path }} record={data} initialCluster={params.get('cluster') || ''} />
}

export function ZoneSettingsPage({ embedded = false }) {
  const { user } = useAuth()
  const path = 'settings/'
  const { data, error, reload } = useData(user.role === 'zone' ? path : null)
  if (user.role !== 'zone') return <Navigate to="/settings?section=account" replace />
  if (error) return <Failure {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading Zone settings…" />
  return <ProfileForm kind="zone" {...{ path, embedded }} record={data.profile} />
}
