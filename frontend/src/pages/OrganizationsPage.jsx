import { ArrowLeft, Pencil, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { fieldError, FormError } from '../components/AuthForm'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { ConfirmDialog, RowActions } from '../components/overlays'
import { OrganizationPicker } from '../components/OrganizationPicker'
import { useToast } from '../components/Toast'
import { AccessDenied, Alert, BackLink, Button, Card, DataTable, EmptyState, ErrorState, FilterBar, FormActions, Input, LinkTabs, Loading,
  NetworkError, PageContainer, PageHeader, Pagination, SectionHeader, Select, Skeleton, StatusIndicator, Textarea, TextLink } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { editorReturn, useEditorOrigin, useListOrigin } from '../lib/navigation'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { AccountsPage } from './AccountsPage'
import { ActivityPage } from './ActivityPage'
import { AnalyticsPage } from './Analytics'

const labels = { cluster: 'Cluster', unit: 'Unit' }
const statuses = { active: 'Active', suspended: 'Suspended', archived: 'Archived' }
const actionLabels = { activate: 'Activate', suspend: 'Suspend', archive: 'Archive', restore: 'Restore' }
const apiRoot = (kind) => `organizations/${kind}/`
const routeRoot = (kind) => `/${kind}s`
const directory = (kind) => kind === 'cluster' ? '/organizations' : '/organizations?section=units'

function Failure({ error, reload }) {
  if (error.status === 403) return <AccessDenied description="Your account cannot access this organization information." />
  return navigator.onLine
    ? <ErrorState description={error.message} retry={reload} />
    : <NetworkError retry={reload} />
}

function OrganizationFilters({ values, update, clear, showParent }) {
  const [draft, setDraft] = useState({ status: values.status, cluster: values.cluster || '' })
  const [parent, setParent] = useState(null)
  useEffect(() => setDraft({ status: values.status, cluster: values.cluster || '' }), [values.status, values.cluster])
  const activeFilters = []
  if (values.status) activeFilters.push({ key: 'status', label: 'Status', value: statuses[values.status] || values.status })
  if (values.cluster && showParent) activeFilters.push({ key: 'cluster', label: 'Parent', value: String(parent?.id) === values.cluster ? parent.name : 'Selected Cluster' })
  return <FilterBar label="Directory filters" mobileSheet activeFilters={activeFilters} onClear={clear} onSubmit={(event) => {
    event.preventDefault()
    update({ ...draft, page: 1 })
  }}>
    <Select label="Status" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
      <option value="">All statuses</option>{Object.entries(statuses).map(([value, label]) =>
        <option value={value} key={value}>{label}</option>)}
    </Select>
    {showParent && <OrganizationPicker role="cluster" label="Parent Cluster" required={false} emptyLabel="All Clusters"
      selected={draft.cluster} selectedOption={String(parent?.id) === draft.cluster ? parent : undefined} onSelect={(cluster, option) => {
        setParent(option)
        setDraft({ ...draft, cluster })
      }} />}
    <Button type="submit" tone="secondary">Apply filters</Button>
  </FilterBar>
}

function OrganizationDirectory({ kind, linkedCluster, embedded }) {
  const label = labels[kind]
  const origin = useListOrigin()
  const base = routeRoot(kind)
  const showParent = kind === 'unit' && !linkedCluster
  const { values, update, clear } = useDirectoryQuery({
    search: '', status: '', sort: 'name', page: 1, ...(showParent ? { cluster: '' } : {}),
  })
  const requestParams = { ...values, ...(linkedCluster ? { cluster: linkedCluster.id } : {}) }
  const { data, error, reload, refreshing } = useData(apiRoot(kind) + '?' + new URLSearchParams(requestParams),
    { delay: values.search.trim() ? 260 : 0, keepOnReload: true })
  const columns = [
    { key: 'name', label, rowHeader: true, sortable: true, render: (item) => <TextLink to={`${base}/${item.id}`} state={origin}>{item.name}</TextLink> },
    ...(showParent ? [{ key: 'cluster_name', label: 'Parent Cluster' }] : []),
    { key: 'status', label: 'Status', render: (item) => <><StatusIndicator status={item.status} />
      {item.status === 'active' && item.cluster_status && item.cluster_status !== 'active' && <small>Blocked by parent Cluster</small>}</> },
    { key: 'actions', label: 'Actions', render: (item) => <RowActions label={`Actions for ${item.name}`}>{(close) => <>
      <TextLink className="menu-item" onClick={close} to={`${base}/${item.id}`} state={origin}>View details and status</TextLink>
      <TextLink className="menu-item" onClick={close} to={`${base}/${item.id}/edit`} state={origin}>Edit {label}</TextLink>
    </>}</RowActions> },
  ]
  const create = !linkedCluster || linkedCluster.status === 'active'
    ? <Button to={`${base}/new${linkedCluster ? '?cluster=' + linkedCluster.id : ''}`} icon={Plus}
      state={linkedCluster ? { ...origin, parent: { id: linkedCluster.id, name: linkedCluster.name } } : origin}>Create {label}</Button> : undefined
  const heading = linkedCluster ? 'Associated Units' : label + 's'
  const filtered = values.search || values.status || values.cluster
  return <section className="stack compact-stack">
    {embedded || linkedCluster ? <SectionHeader title={heading} actions={create} /> : <PageHeader title={heading} actions={create} />}
    <DirectorySearch label={`Search ${heading.toLowerCase()}`} placeholder={`Find by ${label.toLowerCase()} name`}
      value={values.search} onSearch={(search) => update({ search, page: 1 })} />
    <OrganizationFilters {...{ values, update, clear, showParent }} />
    {error && <Failure error={error} reload={() => values.page === 1 ? reload() : update({ page: 1 })} />}
    {!data && !error && <Skeleton label={`Loading ${heading.toLowerCase()}…`} />}
    {data?.results.length === 0 && <EmptyState title={filtered ? 'No matching organizations' : `No ${heading.toLowerCase()} yet`}
      action={filtered ? <Button tone="ghost" onClick={clear}>Clear filters</Button> : create} />}
    {data?.results.length > 0 && <Card className="directory">
      <DataTable label={`${label} directory`} rows={data.results} columns={columns} loading={refreshing}
        sort={['name', '-name'].includes(values.sort) ? { key: 'name', direction: values.sort === '-name' ? 'desc' : 'asc' } : undefined}
        onSort={(_, direction) => update({ sort: direction === 'desc' ? '-name' : 'name', page: 1 })} />
      <Pagination {...data} page={values.page} onChange={(page) => update({ page })} />
    </Card>}
  </section>
}

export function OrganizationListPage({ kind, embedded }) {
  return <OrganizationDirectory key={kind} {...{ kind, embedded }} />
}

function OrganizationOverview({ record, kind, own = false }) {
  const parent = own ? record.parent_cluster_name : record.cluster_name
  return <Card className="stack compact-stack">
    <SectionHeader title="Organization summary" actions={<StatusIndicator status={record.status} />} />
    <dl className="detail-grid">
      <div><dt>Type</dt><dd>{labels[kind]}</dd></div>
      {parent && <div><dt>Parent Cluster</dt><dd>{own ? parent : <TextLink to={`/clusters/${record.cluster}`}>{parent}</TextLink>}</dd></div>}
      {record.unit_count != null && <div><dt>Associated Units</dt><dd><TextLink to="?tab=units">{record.unit_count}</TextLink></dd></div>}
      {record.account_count != null && <div><dt>Accounts</dt><dd><TextLink to="?tab=accounts">{record.account_count}</TextLink></dd></div>}
    </dl>
    {!own && record.cluster_status && record.cluster_status !== 'active' && <Alert tone="warning">Access is blocked by the parent Cluster.</Alert>}
    {record.activation_unavailable_reason && <p className="muted">{record.activation_unavailable_reason}</p>}
  </Card>
}

export function OwnOrganizationPage({ embedded = false }) {
  const { user } = useAuth()
  const { data, error, reload } = useData(user.role === 'zone' ? null : 'settings/')
  if (user.role === 'zone') return <Navigate to="/settings" replace />
  if (error) return <Failure {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading organization profile…" />
  const profile = data.profile
  return <section className="stack compact-stack">
    {embedded ? <SectionHeader title={profile.name} /> : <PageHeader title={profile.name} />}
    <OrganizationOverview record={profile} kind={profile.kind} own />
  </section>
}

function lifecycleConsequence(action, kind) {
  if (action === 'restore') return 'Restore this organization to Suspended. Activate it separately to restore access.'
  if (action === 'activate') return kind === 'cluster'
    ? 'This restores eligibility for active Cluster accounts and active Units under this Cluster.'
    : 'Active Unit accounts can sign in again while the parent Cluster remains active.'
  return kind === 'cluster'
    ? 'This revokes sessions for this Cluster and its Units. Units retain their recorded statuses.'
    : 'This revokes the Unit’s sessions and blocks its accounts from signing in.'
}

function Lifecycle({ path, record, kind, action, onClose, onSaved }) {
  const url = `${path}lifecycle/`
  const { data, error, reload } = useData(url + '?action=' + action)
  const { busy, submit } = useSubmission()
  const [failure, setFailure] = useState(null)
  const [reason, setReason] = useState('')
  const { confirm: discard } = useUnsaved(Boolean(reason))
  const verb = actionLabels[action]

  function save() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(url, { method: 'POST', body: { action, token: data.token, reason } })
        onSaved()
      } catch (exception) {
        setFailure(exception)
        if (exception.status === 409) reload()
      }
    })
  }

  return <ConfirmDialog title={`${verb} ${record.name}?`} description={lifecycleConsequence(action, kind)} busy={busy}
    onClose={() => discard(onClose)} onConfirm={save}
    confirmLabel={verb} disabled={!data || !reason.trim()} destructive={['archive', 'suspend'].includes(action)}>
    <div className="stack compact-stack">
      <FormError error={failure || error} />
      {!data && !error && <Loading label="Checking affected organizations…" />}
      {error && <Button tone="ghost" onClick={reload}>Check impact again</Button>}
      {data && <>
        <p>New status <StatusIndicator status={data.target_status} /></p>
        <details open={data.affected.length <= 4} className="lifecycle-impact">
          <summary>Affected organizations ({data.affected.length})</summary>
          <ul className="affected-list">{data.affected.map((item) => <li key={`${item.kind}-${item.id}`}>
            <strong>{item.name}</strong> <StatusIndicator status={item.status} />
          </li>)}</ul>
        </details>
      </>}
      <Textarea label="Reason" required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
    </div>
  </ConfirmDialog>
}

export function OrganizationDetailPage({ kind }) {
  const { id } = useParams()
  return <OrganizationDetail key={`${kind}-${id}`} {...{ kind, id }} />
}

function OrganizationDetail({ kind, id }) {
  const [params] = useSearchParams()
  const editorOrigin = useEditorOrigin()
  const [action, setAction] = useState(null)
  const toast = useToast()
  const path = `${apiRoot(kind)}${id}/`
  const base = routeRoot(kind)
  const { data, error, reload, refreshing } = useData(path, { keepOnReload: true })
  const tabs = [['profile', 'Overview'], ...(kind === 'cluster' ? [['units', 'Units']] : []),
    ['accounts', 'Accounts'], ['history', 'Audit history'], ['performance', 'Performance']]
  const requestedTab = params.get('tab')
  const tab = tabs.some(([key]) => key === requestedTab) ? requestedTab : 'profile'
  if (error) return <Failure {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading organization…" />
  const scope = { id, kind, name: data.name, accountEligibility: data.account_eligibility }
  const actions = (data.lifecycle_actions ?? []).filter((value) => Object.hasOwn(actionLabels, value))
  return <section className="stack">
    <PageHeader title={data.name} description={labels[kind]}
      actions={<><BackLink to={directory(kind)} className="desktop-back-action">Directory</BackLink>
        <Button to={`${base}/${id}/edit`} state={editorOrigin} tone="secondary" icon={Pencil}>Edit</Button></>}
      secondaryActions={actions.length && !refreshing ? (close) => actions.map((value) => <button key={value}
        type="button" className="menu-item" onClick={() => { close(); setAction(value) }}>{actionLabels[value]}</button>) : undefined} />
    <LinkTabs label="Organization details" current={tab} items={tabs.map(([id, label]) => ({ id, label, to: `?tab=${id}` }))} />
    {tab === 'performance' ? <AnalyticsPage zone scope={scope} /> : tab === 'accounts' ? <AccountsPage scope={scope} />
      : tab === 'history' ? <ActivityPage scope={scope} />
        : tab === 'units' ? <OrganizationDirectory kind="unit" linkedCluster={data} />
          : <OrganizationOverview record={data} kind={kind} />}
    {action && <Lifecycle {...{ path, kind, action }} record={data} onClose={() => setAction(null)} onSaved={() => {
      setAction(null)
      reload()
      toast({ message: 'Organization status updated.' })
    }} />}
  </section>
}

function ProfileForm({ timezone, kind, record = {}, path, initialCluster = '', initialParent, embedded = false }) {
  const zone = kind === 'zone'
  const unit = kind === 'unit'
  const label = zone ? 'Zone profile' : labels[kind]
  const toast = useToast()
  const navigate = useNavigate()
  const { state } = useLocation()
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
  const cancelUrl = zone ? '/dashboard' : record.id && !state?.directlyFromList ? `${routeRoot(kind)}/${record.id}` : directory(kind)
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
  useEffect(() => {
    if (!proposal) return
    if (editorReturn(state, proposal)) navigate(-1)
    else navigate(proposal, { replace: true, state })
  }, [navigate, proposal, state])

  function submitForm(event) {
    event.preventDefault()
    if (proposal || busy || (editing && !dirty)) return
    if (record.id && unit && String(record.cluster) !== draft.cluster) setMove(true)
    else save()
  }

  return <PageContainer as="section" width="form" className="stack">
    {embedded ? <SectionHeader title={label} /> : <PageHeader title={zone ? label : `${record.id ? 'Edit' : 'Create'} ${label}`}
      actions={<Button to={cancelUrl} tone="quiet" icon={ArrowLeft} className="desktop-back-action">{zone ? 'Dashboard' : 'Back'}</Button>} />}
    <Card>
      <form className="stack" onSubmit={submitForm}>
        <FormError error={error} />
        <fieldset className="stack" disabled={busy}>
          <Input label="Name" name="name" required maxLength={150} value={draft.name}
            error={fieldError(error, 'name')} onChange={(event) => update('name', event.target.value)} />
          {zone && timezone && <dl className="detail-grid"><div><dt>Time zone</dt><dd>{timezone}</dd></div></dl>}
          {unit && (record.status === 'archived'
            ? <p className="muted">Parent Cluster: {record.cluster_name}. Restore this Unit before moving it.</p>
            : <OrganizationPicker role="cluster" label="Parent Cluster" accountAssignment="active"
              name="cluster" fieldError={fieldError(error, 'cluster')} selected={draft.cluster}
              selectedOption={record.cluster_name && String(record.cluster) === draft.cluster
                ? { id: record.cluster, name: record.cluster_name, eligible_for_active_account: true }
                : String(initialParent?.id) === draft.cluster
                  ? { ...initialParent, eligible_for_active_account: true } : undefined}
              onSelect={(value) => update('cluster', value)} />)}
        </fieldset>
        <FormActions sticky={!embedded}>
          <Button type="submit" busy={busy} disabled={editing && !dirty}>Save {zone ? 'profile' : label}</Button>
          {!embedded && <BackLink to={cancelUrl} tone="outline" disabled={busy}>Cancel</BackLink>}
        </FormActions>
      </form>
    </Card>
    {move && <ConfirmDialog title={`Move ${record.name} to another Cluster?`}
      description={`The Unit will leave ${record.cluster_name}. Its accounts stay assigned to the Unit, and their existing sessions will be revoked.`}
      confirmLabel="Move Unit" busy={busy} onConfirm={save} onClose={() => setMove(false)}><FormError error={error} /></ConfirmDialog>}
    {dialog}
  </PageContainer>
}

export function OrganizationFormPage({ kind }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { state } = useLocation()
  const path = id ? `${apiRoot(kind)}${id}/` : apiRoot(kind)
  const { data, error, reload } = useData(id ? path : null)
  if (error) return <Failure {...{ error, reload }} />
  if (id && !data) return <Skeleton label="Loading organization…" />
  return <ProfileForm key={`${kind}-${id}`} {...{ kind, path }} record={data}
    initialCluster={params.get('cluster') || ''} initialParent={state?.parent} />
}

export function ZoneSettingsPage({ embedded = false }) {
  const { user } = useAuth()
  const path = 'settings/'
  const { data, error, reload } = useData(user.role === 'zone' ? path : null)
  if (user.role !== 'zone') return <Navigate to="/settings?section=account" replace />
  if (error) return <Failure {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading Zone settings…" />
  return <ProfileForm kind="zone" {...{ path, embedded }} record={data.profile} timezone={data.settings?.timezone} />
}
