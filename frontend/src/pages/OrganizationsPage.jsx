import { AnalyticsPage } from "./Analytics"
import { ArrowLeft, Building2, Pencil, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { CommitteeSummary } from "../components/CommitteeFields"
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Badge, Button, Card, Checkbox, DataTable, EmptyState, ErrorState, FileUpload, FilterBar, ImagePreview, Input, LinkTabs, Loading, PageHeader, Pagination, SearchField, SearchableSelect, SectionHeader, Select, Skeleton, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { AccountsPage } from './AccountsPage'
import { ActivityPage } from './ActivityPage'

const profileFields = [
  ['name', 'Name', 'text', 150], ['code', 'Code', 'text', 32],
  ['contact_name', 'Contact name', 'text', 150], ['contact_email', 'Contact email', 'email', 254],
  ['contact_phone', 'Contact phone', 'tel', 32],
]
const labels = { cluster: 'Cluster', unit: 'Unit' }
const statuses = ['active', 'suspended', 'archived']
const actionLabels = { activate: 'Activate', suspend: 'Suspend', archive: 'Archive', restore: 'Restore' }
const statusTone = { active: 'success', suspended: 'warning', archived: 'neutral' }
const apiRoot = (kind) => `organizations/${kind}s/`
const routeRoot = (kind) => `/${kind}s`

function StatusBadge({ status }) {
  return <Badge tone={statusTone[status]}>{status[0].toUpperCase() + status.slice(1)}</Badge>
}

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

function OrganizationDirectory({ kind, cluster, clusterName }) {
  const label = labels[kind]
  const base = routeRoot(kind)
  const [parent, setParent] = useState('')
  const [filters, setFilters] = useState({ search: '', status: '', sort: 'name', page: 1 })
  const { data, error, reload } = useData(apiRoot(kind) + '?' + new URLSearchParams({ ...filters, ...(cluster ? { cluster } : {}) }))
  const columns = [
    { key: 'name', label, rowHeader: true, render: (item) => <Button tone="quiet" to={`${base}/${item.id}`}>{item.name}</Button> },
    { key: 'code', label: 'Code' },
    ...(kind === 'unit' && !cluster ? [{ key: 'cluster_name', label: 'Parent Cluster' }] : []),
    { key: 'status', label: 'Status', render: (item) => <><StatusBadge status={item.status} />
      {item.status === 'active' && item.cluster_status && item.cluster_status !== 'active' && <small>Blocked by parent Cluster</small>}</> },
    { key: 'contact_name', label: 'Contact', render: (item) => item.contact_name || '—' },
  ]
  const create = <Button to={`${base}/new${cluster ? `?cluster=${cluster}` : ''}`} icon={Plus}>Create {label}</Button>
  return <section className="stack">
    {cluster ? <SectionHeader title="Associated Units" description={clusterName} actions={create} /> : <PageHeader title={`${label}s`} actions={create} />}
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

export function OrganizationListPage({ kind }) {
  return <OrganizationDirectory key={kind} kind={kind} />
}

function ProfileCard({ record, own = false }) {
  return <Card className="stack">
    <SectionHeader title="Organizational information" actions={<StatusBadge status={record.status} />} />
    {record.logo_url && <div className="organization-logo"><ImagePreview src={record.logo_url} alt={`${record.name} logo`} /></div>}
    {record.description && <p className="preserve-lines">{record.description}</p>}
    {record.cluster_status && record.cluster_status !== 'active' && <Alert tone="warning">Access is blocked by the parent Cluster.</Alert>}
    <dl className="detail-grid">
      {[['Code', record.code], ['Address', record.address], ['Contact name', record.contact_name],
        ['Contact email', record.contact_email], ['Contact phone', record.contact_phone],
        ...(own ? [['Organization type', labels[record.kind]]] : []),
        ...(own && record.parent_cluster_name ? [['Parent Cluster', record.parent_cluster_name]] : []),
        ...(!own && record.cluster_name ? [['Parent Cluster', <Button to={`/clusters/${record.cluster}`} tone="quiet">{record.cluster_name}</Button>]] : [])
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="preserve-lines">{value || 'Unspecified'}</dd></div>)}
    </dl>
  </Card>
}

export function OwnOrganizationPage() {
  const { user } = useAuth()
  const { data, error, reload } = useData(user.role === 'zone' ? null : 'organizations/me/')
  if (user.role === 'zone') return <Navigate to="/settings" replace />
  if (error) return <Failure {...{ error, reload }} />
  return <section className="stack"><PageHeader title={data?.name || 'My Organization'}
    description={data ? `${labels[data.kind]} · ${data.code}` : undefined} />
    {data ? <><ProfileCard record={data} own /><CommitteeSummary summary={data.committee} scope={{ kind: user.role, id: user.organization.id }} /></> : <Skeleton label="Loading organization profile…" />}
  </section>
}

function Lifecycle({ path, record, kind, action, onClose, onSaved }) {
  const url = `${path}lifecycle/${action}/`
  const [failure, setFailure] = useState(null)
  const { data, error, reload } = useData(url)
  const { busy, submit } = useSubmission()
  const verb = actionLabels[action]
  const title = `${verb} ${record.name}?`
  const [reason, setReason] = useState('')
  const [saved, setSaved] = useState(false)
  const { confirm: discard } = useUnsaved(!saved && Boolean(reason))
  function confirm() {
    submit(async () => {
      setFailure(null)
      try { await apiRequest(url, { method: 'POST', body: { token: data.token, reason } }); setSaved(true); onSaved() }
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
        <li key={`${item.kind}-${item.id}`}><strong>{item.name}</strong> <span className="muted">({item.code}, {labels[item.kind]})</span> <StatusBadge status={item.status} /></li>)}</ul>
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
      actions={<><Button to={base} tone="quiet" icon={ArrowLeft}>Directory</Button><Button to={`${base}/${id}/edit`} icon={Pencil}>Edit profile</Button></>} />
    <LinkTabs label="Organization details" current={tab} items={tabs.map(([id, label]) => ({ id, label, to: `?tab=${id}` }))} />
    {tab === 'performance' ? <AnalyticsPage zone scope={scope} /> : tab === 'accounts' ? <AccountsPage scope={{ ...scope, accountEligibility: data.account_eligibility }} /> : tab === 'history' ? <ActivityPage scope={scope} /> :
      tab === 'units' && kind === 'cluster' ? <OrganizationDirectory kind="unit" cluster={id} clusterName={data.name} /> : <>
        <ProfileCard record={data} />
        <CommitteeSummary summary={data.committee} scope={scope} />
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

const settingsFields = [
  ['portal_title', 'Portal title', 'text', 180], ['brand_color', 'Brand color', 'text', 7],
  ['timezone', 'Timezone', 'text', 64],
]

function ProfileForm({ kind, record = {}, settings, path, initialCluster = '' }) {
  const zone = kind === 'zone'
  const unit = kind === 'unit'
  const label = zone ? 'Zone profile and settings' : labels[kind]
  const toast = useToast()
  const navigate = useNavigate()
  const { updateBrand } = useBranding()
  const { restore } = useAuth()
  const [error, setError] = useState(null)
  const [file, setFile] = useState(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [fileKey, setFileKey] = useState(0)
  const [preview, setPreview] = useState(null)
  const [move, setMove] = useState(false)
  const [proposal, setProposal] = useState(null)
  const { busy, submit } = useSubmission()
  const [baseline, setBaseline] = useState(() => ({
    ...Object.fromEntries([...profileFields, ['description'], ['address']].map(([key]) => [key, record[key] ?? ''])),
    ...(unit ? { cluster: String(record.cluster ?? initialCluster) } : {}),
    ...(zone ? settings : {}),
  }))
  const [draft, setDraft] = useState(baseline)
  const [logoUrl, setLogoUrl] = useState(record.logo_url)
  const dirty = Boolean(file || removeLogo || JSON.stringify(baseline) !== JSON.stringify(draft))
  const { dialog } = useUnsaved(dirty)
  const cancelUrl = zone ? '/dashboard' : record.id ? `${routeRoot(kind)}/${record.id}` : routeRoot(kind)
  const editing = zone || Boolean(record.id)
  const update = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }))

  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function save() {
    submit(async () => {
      setError(null)
      const body = new FormData()
      for (const [key, value] of Object.entries(draft)) {
        if (!editing || baseline[key] !== value) body.set(key, value)
      }
      if (file) body.set('logo', file)
      if (removeLogo) body.set('remove_logo', 'true')
      try {
        const result = await apiRequest(path, { method: editing ? 'PATCH' : 'POST', body })
        setMove(false)
        setBaseline(draft)
        setFile(null)
        setRemoveLogo(false)
        setFileKey((key) => key + 1)
        if (zone) {
          setLogoUrl(result.profile.logo_url)
          updateBrand(result)
          toast({ message: 'Zone profile and settings saved.' })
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
    <PageHeader title={zone ? label : `${record.id ? 'Edit' : 'Create'} ${label}`}
      actions={<Button to={cancelUrl} tone="quiet" icon={ArrowLeft}>{zone ? 'Dashboard' : 'Back'}</Button>} />
    <Card>
      <form className="stack" onSubmit={submitForm}>
        <FormError error={error} />
        <div className="form-grid">
          {profileFields.map(([name, fieldLabel, type, maxLength]) => <Input key={name} {...{ name, type, maxLength }} label={fieldLabel}
            value={draft[name]} onChange={(event) => update(name, event.target.value)} required={name === 'name' || name === 'code'} />)}
          <Textarea label="Address" name="address" maxLength={6000} value={draft.address} onChange={(event) => update('address', event.target.value)} />
        </div>
        <Textarea label="Description" name="description" maxLength={6000} value={draft.description} onChange={(event) => update('description', event.target.value)} />
        {unit && <ClusterPicker required activeOnly value={draft.cluster} onChange={(value) => update('cluster', value)}
          selectedName={String(record.cluster) === draft.cluster ? record.cluster_name : undefined} />}
        <FileUpload label="Logo" key={fileKey} accept="image/png,image/jpeg,image/webp" disabled={removeLogo}
          hint="PNG, JPEG or WebP. Maximum 2 MB and 2048 × 2048 pixels."
          onFiles={([selected]) => setFile(selected ?? null)} />
        {logoUrl && <Checkbox label="Remove current logo" checked={removeLogo} onChange={(event) => {
          setRemoveLogo(event.target.checked)
          setFile(null)
          setFileKey((key) => key + 1)
        }} />}
        {!removeLogo && (preview || logoUrl) && <div className="organization-logo"><ImagePreview src={preview || logoUrl} alt="Logo preview" /></div>}
        {zone && <>
          <SectionHeader title="Portal settings" />
          <div className="form-grid">{settingsFields.map(([name, fieldLabel, type, maxLength]) =>
            <Input key={name} {...{ name, type, maxLength }} label={fieldLabel} value={draft[name]}
              hint={name === 'brand_color' ? 'Six-digit hex, such as #146447.' : name === 'timezone' ? 'IANA timezone, such as Asia/Kolkata.' : undefined}
              onChange={(event) => update(name, event.target.value)} required />)}</div>
          <Textarea label="Portal description" name="portal_description" maxLength={6000} value={draft.portal_description}
            onChange={(event) => update('portal_description', event.target.value)} />
        </>}
        <div className="actions"><Button type="submit" busy={busy} icon={Building2}
          disabled={editing && !dirty}>Save {zone ? 'settings' : label}</Button></div>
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

export function ZoneSettingsPage() {
  const { user } = useAuth()
  const path = 'zone/profile/'
  const { data, error, reload } = useData(user.role === 'zone' ? path : null)
  if (user.role !== 'zone') return <Navigate to="/account" replace />
  if (error) return <Failure {...{ error, reload }} />
  if (!data) return <Skeleton label="Loading Zone settings…" />
  return <ProfileForm kind="zone" {...{ path }} record={data.profile} settings={data.settings} />
}
