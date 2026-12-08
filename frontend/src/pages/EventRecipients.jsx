import { Plus, UserMinus } from 'lucide-react'
import { useState } from 'react'
import { FormError } from '../components/AuthForm'
import { EventError, OrganizationPicker } from '../components/EventParts'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Button, Card, DataTable, EmptyState, FilterBar, Pagination, SearchField, SectionHeader, Select, Skeleton, StatusIndicator, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { formatActivityTime } from '../lib/branding'
import { eventPath, targetTypes } from '../lib/events'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const empty = { cluster_ids: [], unit_ids: [] }
export function EventRecipients({ event }) {
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [filters, setFilters] = useState({ page: 1 })
  const [adding, setAdding] = useState(false)
  const [selection, setSelection] = useState(empty)
  const [reason, setReason] = useState('')
  const [withdraw, setWithdraw] = useState(null)
  const [failure, setFailure] = useState(null)
  const { confirm, dialog } = useUnsaved(Boolean((adding && (reason || selection.cluster_ids.length || selection.unit_ids.length)) ||
    (withdraw && reason)))
  const path = eventPath(event.id, 'assignments/')
  const { data, error, reload } = useData(path + '?' + new URLSearchParams(filters))
  const editable = event.status === 'published'

  function clear() {
    setReason(''); setFailure(null); setSelection(empty); setWithdraw(null); setAdding(false)
  }

  function commit(action) {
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

  const columns = [
    { key: 'organization_name', label: 'Organization', rowHeader: true, render: (row) => <>{row.organization_name}<small>{row.organization_code}</small></> },
    { key: 'kind', label: 'Type', render: (row) => row.kind === 'cluster' ? 'Cluster' : 'Unit' },
    { key: 'parent_cluster_name', label: 'Parent Cluster at assignment', render: (row) => row.parent_cluster_name || '—' },
    { key: 'assigned_at', label: 'Assigned', render: (row) => <>{formatActivityTime(row.assigned_at, event.timezone)}{row.assigned_by && <small>{row.assigned_by}</small>}</> },
    { key: 'withdrawn_at', label: 'Status', render: (row) => row.withdrawn_at ?
      <><StatusIndicator status="withdrawn" /><small>{formatActivityTime(row.withdrawn_at, event.timezone)}{row.withdrawn_by ? ` · ${row.withdrawn_by}` : ''}</small><small>{row.withdrawal_reason}</small></>
      : <StatusIndicator status="assigned" /> },
    ...(editable ? [{ key: 'actions', label: 'Actions', render: (row) => !row.withdrawn_at && <Button icon={UserMinus} tone="quiet"
      disabled={busy} onClick={() => confirm(() => { clear(); setWithdraw(row) })}>Withdraw</Button> }] : []),
  ]
  return <section className="stack">
    <SectionHeader title="Recipient assignments"
      description={`${targetTypes[event.target_type]} · Parent Cluster and organization names are recorded at assignment.`}
      actions={editable && !adding && <Button icon={Plus} onClick={() => { clear(); setAdding(true) }}>Add recipients</Button>} />
    {event.status === 'draft' && <Alert>Recipient assignments are created at publication. Use the publication preview to review eligible organizations.</Alert>}
    {adding && <Card><form className="stack" onSubmit={(event) => { event.preventDefault(); commit('add') }}>
      <FormError error={failure} />
      <OrganizationPicker type={event.target_type} selection={selection} onChange={setSelection} disabled={busy} />
      <Textarea label="Reason for adding recipients" required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      <div className="actions"><Button type="submit" busy={busy} disabled={!reason.trim() || !selection.cluster_ids.length && !selection.unit_ids.length}>Add selected recipients</Button>
        <Button tone="secondary" disabled={busy} onClick={() => confirm(clear)}>Cancel</Button></div>
    </form></Card>}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField name="search" label="Search assignments" maxLength={150} />
      <Select name="kind" label="Organization type"><option value="">All types</option><option value="cluster">Cluster</option><option value="unit">Unit</option></Select>
      <Select name="status" label="Assignment status"><option value="">All statuses</option><option value="assigned">Assigned</option><option value="withdrawn">Withdrawn</option></Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    {error && <EventError error={error} retry={() => filters.page === 1 ? reload() : setFilters((current) => ({ ...current, page: 1 }))} />}
    {!data && !error && <Skeleton label="Loading recipient history…" />}
    {data?.count === 0 && <EmptyState title="No matching assignments" />}
    {data?.results.length > 0 && <Card className="directory">
      <DataTable label="Recipient assignment history" rows={data.results} {...{ columns }} />
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((current) => ({ ...current, page }))} />
    </Card>}
    {withdraw && <ConfirmDialog title={`Withdraw ${withdraw.organization_name}?`}
      description="The organization will lose access to this event. Its assignment will stay in history."
      confirmLabel="Withdraw recipient" destructive busy={busy} disabled={!reason.trim()}
      onClose={() => confirm(clear)} onConfirm={() => commit('withdraw')}>
      <div className="stack"><FormError error={failure} />
        <Textarea label="Withdrawal reason" required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
    </ConfirmDialog>}
    {dialog}
  </section>
}
