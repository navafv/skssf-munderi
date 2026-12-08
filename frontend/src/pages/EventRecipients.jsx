import { Plus, UserMinus } from 'lucide-react'
import { useState } from 'react'
import { fieldError, FormError } from '../components/AuthForm'
import { DirectorySearch } from '../components/DirectorySearch'
import { EventError } from '../components/EventParts'
import { DeadlineTime, RecipientScope } from '../components/events/EventRecord'
import { RecipientSelector } from '../components/events/RecipientSelector'
import { ConfirmDialog, RowActions } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Button, Card, DataTable, EmptyState, FilterBar, Pagination, SectionHeader, Select, Skeleton, StatusIndicator, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { eventPath } from '../lib/events'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const empty = { cluster_ids: [], unit_ids: [] }
const defaultFilters = { page: 1, search: '', kind: '', status: '' }

export function EventRecipients({ event, onPreview }) {
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [filters, setFilters] = useState(defaultFilters)
  const [adding, setAdding] = useState(false)
  const [selection, setSelection] = useState(empty)
  const [reason, setReason] = useState('')
  const [withdraw, setWithdraw] = useState(null)
  const [failure, setFailure] = useState(null)
  const selectedCount = selection.cluster_ids.length + selection.unit_ids.length
  const { confirm: discard } = useUnsaved(Boolean((adding && (reason || selectedCount)) || (withdraw && reason)))
  const path = eventPath(event.id, 'assignments/')
  const query = event.status === 'draft' ? null : path + '?' + new URLSearchParams(filters)
  const { data, error, reload, refreshing } = useData(query,
    { delay: filters.search.trim() ? 250 : 0, keepOnReload: true })
  const editable = event.status === 'published'
  const columns = [
    { key: 'organization_name', label: 'Organization', rowHeader: true, render: (row) => <>{row.organization_name}
      {row.parent_cluster_name && <small>Parent at assignment · {row.parent_cluster_name}</small>}</> },
    { key: 'kind', label: 'Type', render: (row) => row.kind === 'cluster' ? 'Cluster' : 'Unit' },
    { key: 'assigned_at', label: 'Assigned', render: (row) => <><DeadlineTime value={row.assigned_at} timezone={event.timezone} />
      {row.assigned_by && <small>{row.assigned_by}</small>}</> },
    { key: 'withdrawn_at', label: 'Status', render: (row) => row.withdrawn_at
      ? <><StatusIndicator status="withdrawn" /><small><DeadlineTime value={row.withdrawn_at} timezone={event.timezone} />
        {row.withdrawn_by ? ` · ${row.withdrawn_by}` : ''}</small><small>{row.withdrawal_reason}</small></>
      : <StatusIndicator status="assigned" /> },
    ...(editable ? [{ key: 'actions', label: 'Actions', render: (row) => !row.withdrawn_at && !refreshing && <RowActions label={`Actions for ${row.organization_name}`}>
      {(close) => <button className="menu-item" type="button" disabled={busy} onClick={() => { close(); clear(); setWithdraw(row) }}>
        <UserMinus aria-hidden="true" />Withdraw recipient
      </button>}
    </RowActions> }] : []),
  ]

  function clear() {
    setReason(''); setFailure(null); setSelection(empty); setWithdraw(null); setAdding(false)
  }
  function update(fields) { setFilters((current) => ({ ...current, ...fields, page: 1 })) }

  function commit(action) {
    if (!reason.trim() || action === 'add' && !selectedCount) return
    submit(async () => {
      setFailure(null)
      try {
        const response = await apiRequest(action === 'add' ? path : `${path}${withdraw.id}/`, {
          method: action === 'add' ? 'POST' : 'PATCH', body: action === 'add' ? { ...selection, reason } : { reason },
        })
        toast({ message: action === 'add' ? `Added ${response.counts.cluster + response.counts.unit} recipients.` : 'Recipient withdrawn.' })
        clear(); reload()
      } catch (exception) { setFailure(exception) }
    })
  }

  const chips = [['kind', 'Type', filters.kind], ['status', 'Status', filters.status]]
    .filter(([, , value]) => value).map(([key, label, value]) => ({ key, label, value }))
  const filtered = filters.search || filters.kind || filters.status
  if (event.status === 'draft') return <EmptyState title="Recipients are assigned when you publish"
    description="Review the saved audience and eligible organizations in the publication preview."
    action={onPreview && <Button onClick={onPreview}>Review publication</Button>} />

  return <section className="stack">
    <SectionHeader title="Recipient assignments" description={<RecipientScope {...{ event }} />}
      actions={editable && <Button icon={Plus} onClick={() => { clear(); setAdding(true) }}>Add recipients</Button>} />
    <DirectorySearch label="Search assignments" placeholder="Organization or parent Cluster" value={filters.search}
      onSearch={(search) => update({ search })} />
    <FilterBar label="Assignment filters" mobileSheet collapsible activeFilters={chips}
      onClear={() => update({ kind: '', status: '' })}
      onSubmit={(event) => { event.preventDefault(); update(Object.fromEntries(new FormData(event.currentTarget))) }}>
      <Select name="kind" label="Organization type" defaultValue={filters.kind}><option value="">All types</option><option value="cluster">Cluster</option><option value="unit">Unit</option></Select>
      <Select name="status" label="Assignment status" defaultValue={filters.status}><option value="">All statuses</option><option value="assigned">Assigned</option><option value="withdrawn">Withdrawn</option></Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    {error && <EventError error={error} retry={() => filters.page === 1 ? reload() : update({})} />}
    {!data && !error && <Skeleton label="Loading recipient history…" />}
    {data?.count === 0 && <EmptyState title={filtered ? 'No matching assignments' : 'No assignments recorded'}
      action={filtered && <Button tone="ghost" onClick={() => setFilters(defaultFilters)}>Clear filters</Button>} />}
    {data?.results.length > 0 && <Card className="directory">
      <DataTable label="Recipient assignment history" rows={data.results} {...{ columns }} loading={refreshing} />
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((current) => ({ ...current, page }))} />
    </Card>}
    {adding && <ConfirmDialog title="Add recipients" description="Selected eligible organizations will receive an assignment. Existing assignments stay in place."
      wide {...{ busy }} disabled={!selectedCount || !reason.trim()} confirmLabel={selectedCount ? `Confirm ${selectedCount} new recipients` : 'Confirm recipients'}
      onClose={() => discard(clear)} onConfirm={() => commit('add')}>
      <fieldset className="stack" disabled={busy}>
        <FormError error={failure} />
        <Alert tone="info">Choose new recipients. The portal checks for existing assignments before saving.</Alert>
        <RecipientSelector type={event.target_type} {...{ selection }} onChange={setSelection} disabled={busy} />
        <Textarea label="Reason for adding recipients" required maxLength={500} value={reason} error={fieldError(failure, 'reason')}
          onChange={(event) => setReason(event.target.value)} />
      </fieldset>
    </ConfirmDialog>}
    {withdraw && <ConfirmDialog title={`Withdraw ${withdraw.organization_name}?`}
      description="The organization will lose access to this event. Its assignment will stay in history."
      confirmLabel="Withdraw recipient" destructive busy={busy} disabled={!reason.trim()}
      onClose={() => discard(clear)} onConfirm={() => commit('withdraw')}>
      <fieldset className="stack" disabled={busy}>
        <FormError error={failure} />
        <Textarea label="Withdrawal reason" required maxLength={500} value={reason} error={fieldError(failure, 'reason')} onChange={(event) => setReason(event.target.value)} />
      </fieldset>
    </ConfirmDialog>}
  </section>
}
