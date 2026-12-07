import { Plus } from 'lucide-react'
import { useState } from 'react'
import { fieldError, FormError } from '../components/AuthForm'
import { CommitteeError } from '../components/CommitteeFields'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Badge, Button, Card, Checkbox, DataTable, DateInput, EmptyState, Input, PageHeader, SectionHeader, Skeleton, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { roleNames } from '../lib/navigation'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const termDraft = { name: '', description: '', start_date: '', end_date: '' }
const designationDraft = {
  name: '', description: '', display_order: 0, is_active: true, single_holder: false,
  for_zone: true, for_cluster: true, for_unit: true,
}
const actionsByStatus = { draft: ['activate', 'archive'], active: ['close'], closed: ['archive'], archived: [] }
const verbs = { activate: 'Activate', close: 'Close', archive: 'Archive' }

export function CommitteeConfigPage({ mode }) {
  return <CommitteeConfig key={mode} mode={mode} />
}

function CommitteeConfig({ mode }) {
  const { data, error, reload } = useData('committees/options/')
  const toast = useToast()
  const [editor, setEditor] = useState(null)
  const [draft, setDraft] = useState(null)
  const [decision, setDecision] = useState(null)
  const [failure, setFailure] = useState(null)
  const { busy, submit } = useSubmission()
  const dirty = Boolean(editor && JSON.stringify(editor.initial) !== JSON.stringify(draft))
  const { confirm, dialog } = useUnsaved(dirty)
  const terms = mode === 'terms'
  const label = terms ? 'term' : 'designation'
  const template = terms ? termDraft : designationDraft
  const savedDesignation = !terms && editor?.id ? data?.designations.find((row) => row.id === editor.id) : null
  const holderLimitLocked = !terms && Boolean(editor?.id) && savedDesignation?.holder_limit_locked !== false
  const update = (field, value) => setDraft((previous) => ({ ...previous, [field]: value }))

  function openEditor(row) {
    confirm(() => {
      setFailure(null)
      const initial = row ? Object.fromEntries(Object.keys(template).map((key) => [key, row[key]])) : { ...template }
      setEditor({ id: row?.id, initial })
      setDraft(initial)
    })
  }

  function save(event) {
    event.preventDefault()
    if (terms && editor.id && !dirty) return
    submit(async () => {
      setFailure(null)
      try {
        const body = terms && editor.id
          ? Object.fromEntries(Object.entries(draft).filter(([field, value]) => value !== editor.initial[field]))
          : { ...draft }
        if (holderLimitLocked) delete body.single_holder
        await apiRequest(`committees/${mode}/${editor.id ? `${editor.id}/` : ''}`, { method: editor.id ? 'PATCH' : 'POST', body })
        setEditor(null); reload(); toast({ message: terms ? 'Committee term saved.' : 'Designation saved.' })
      } catch (exception) {
        setFailure(exception)
        if (!terms && fieldError(exception, 'single_holder')) reload()
      }
    })
  }

  function changeStatus() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(`committees/terms/${decision.row.id}/${decision.action}/`, { method: 'POST' })
        setDecision(null); reload(); toast({ message: 'Committee term status updated.' })
      } catch (exception) { setFailure(exception) }
    })
  }

  const columns = [
    { key: 'name', label: terms ? 'Term' : 'Designation', rowHeader: true, render: (row) => <>{row.name}{row.description && <small>{row.description}</small>}</> },
    ...(terms ? [
      { key: 'start_date', label: 'Start date' }, { key: 'end_date', label: 'End date' },
      { key: 'status', label: 'Status', render: (row) => <Badge tone={row.status === 'active' ? 'success' : 'neutral'}>{row.status}</Badge> },
    ] : [
      { key: 'scope', label: 'Applies to', render: (row) => Object.entries(roleNames).filter(([role]) => row[`for_${role}`]).map(([, name]) => name).join(', ') },
      { key: 'display_order', label: 'Order' }, { key: 'single_holder', label: 'Holder limit', render: (row) => row.single_holder ? 'One holder' : 'Multiple holders' },
      { key: 'is_active', label: 'Status', render: (row) => <Badge tone={row.is_active ? 'success' : 'neutral'}>{row.is_active ? 'Active' : 'Inactive'}</Badge> },
    ]),
    { key: 'actions', label: 'Actions', render: (row) => <div className="actions">
      {(!terms || ['draft', 'active'].includes(row.status)) && <Button tone="quiet" disabled={busy} onClick={() => openEditor(row)}>Edit</Button>}
      {terms && actionsByStatus[row.status].map((action) => <Button key={action} tone="quiet" disabled={busy} onClick={() => confirm(() => {
        setFailure(null); setEditor(null); setDecision({ action, row })
      })}>{verbs[action]}</Button>)}
    </div> },
  ]
  const termDescription = {
    activate: 'This will become the default committee term. Close any current term first.',
    close: 'The directory and appointments will remain available for viewing as history.',
    archive: 'The term and its committee records will stay available in the historical directory.',
  }
  if (error) return <CommitteeError error={error} retry={reload} />
  return <section className="stack">
    <PageHeader title={terms ? 'Committee terms' : 'Committee designations'} actions={<>
      <Button to={terms ? '/committees/designations' : '/committees/terms'} tone="secondary">{terms ? 'Designations' : 'Terms'}</Button>
      <Button icon={Plus} disabled={busy} onClick={() => openEditor(null)}>Create {label}</Button>
    </>} />
    {editor && <Card className="stack">
      <SectionHeader title={`${editor.id ? 'Edit' : 'Create'} ${label}`} />
      <form className="stack" onSubmit={save}>
        <FormError error={failure} />
        <Input label="Name" required maxLength={150} value={draft.name} onChange={(event) => update('name', event.target.value)} />
        <Textarea label="Description" maxLength={6000} value={draft.description} onChange={(event) => update('description', event.target.value)} />
        {terms ? <>
          {editor.id && <Alert>Term dates must include linked member joining dates, reporting periods, events and independent activity dates.</Alert>}
          <div className="form-grid">
            <DateInput label="Start date" required value={draft.start_date} max={draft.end_date || undefined}
              onChange={(event) => update('start_date', event.target.value)} />
            <DateInput label="End date" required value={draft.end_date} min={draft.start_date || undefined}
              onChange={(event) => update('end_date', event.target.value)} />
          </div>
        </> : <>
          <Input label="Display order" type="number" min={0} max={2147483647} required
            value={draft.display_order} onChange={(event) => update('display_order', event.target.value)} />
          <fieldset className="actions"><legend>Applicable organization types</legend>
            {Object.entries(roleNames).map(([role, name]) => <Checkbox key={role} label={name} checked={draft[`for_${role}`]}
              onChange={(event) => update(`for_${role}`, event.target.checked)} />)}
          </fieldset>
          <div className="actions">
            <Checkbox label="Active designation" checked={draft.is_active} onChange={(event) => update('is_active', event.target.checked)} />
            <Checkbox label="One holder per organization and term"
              checked={holderLimitLocked ? (savedDesignation?.single_holder ?? editor.initial.single_holder) : draft.single_holder} disabled={holderLimitLocked}
              onChange={(event) => update('single_holder', event.target.checked)} />
          </div>
          {holderLimitLocked && <p className="muted">Holder limits are fixed after a designation has been used.</p>}
        </>}
        <div className="actions">
          <Button type="submit" busy={busy} disabled={Boolean(terms && editor.id && !dirty)}>Save {label}</Button>
          <Button tone="secondary" disabled={busy} onClick={() => confirm(() => { setEditor(null); setFailure(null) })}>Cancel</Button>
        </div>
      </form>
    </Card>}
    {!data && <Skeleton label={`Loading ${mode}…`} />}
    {data?.[mode].length === 0 && <EmptyState title={`No ${mode} configured`} />}
    {data?.[mode].length > 0 && <Card className="directory"><DataTable rows={data[mode]} {...{ columns }} label={`Committee ${mode}`} /></Card>}
    {decision && <ConfirmDialog title={`${verbs[decision.action]} ${decision.row.name}?`} description={termDescription[decision.action]}
      confirmLabel={verbs[decision.action]} destructive={decision.action !== 'activate'}
      busy={busy} onConfirm={changeStatus} onClose={() => { setDecision(null); setFailure(null) }}><FormError error={failure} /></ConfirmDialog>}
    {dialog}
  </section>
}
