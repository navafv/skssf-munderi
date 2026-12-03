import { ArrowLeft, Pencil, ShieldOff, Archive } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { appointmentDraft, CommitteeError, emptyPosition, memberLink, memberPath, memberStatus, OrganizationSelect, PositionFields, positionPayload, scopeLink, scopeQuery, startingScope } from '../components/CommitteeFields'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Avatar, Badge, Button, Card, Checkbox, DataTable, DateInput, FileUpload, ImagePreview, Input, PageHeader, SectionHeader, Skeleton, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const contactFields = [
  ['full_name', 'Full name', 'text', 150], ['mobile', 'Mobile number', 'tel', 32],
  ['whatsapp', 'WhatsApp number (optional)', 'tel', 32], ['email', 'Email (optional)', 'email', 254],
]

export function CommitteeMemberDetailPage() {
  const { id } = useParams()
  return <MemberDetail key={id} id={id} />
}

function MemberDetail({ id }) {
  const { timezone } = useBranding()
  const toast = useToast()
  const [action, setAction] = useState(null)
  const [error, setError] = useState(null)
  const { busy, submit } = useSubmission()
  const record = useData(memberPath(id))
  const config = useData('committees/options/')
  if (record.error || config.error) return <CommitteeError error={record.error || config.error} retry={record.error ? record.reload : config.reload} />
  if (!record.data || !config.data) return <Skeleton label="Loading committee member…" />
  const member = record.data
  const current = config.data.terms.find((term) => term.id === member.term)
  const editable = current?.status === 'active' && member.status !== 'archived'
  const positions = member.positions.filter((item) => !item.ended_at)
  const date = (value) => <time dateTime={value}>{formatActivityTime(value, timezone)}</time>

  function confirm() {
    submit(async () => {
      setError(null)
      try {
        await apiRequest(memberPath(id) + action + '/', { method: 'POST' })
        setAction(null); record.reload(); toast({ message: 'Member status updated.' })
      } catch (failure) { setError(failure) }
    })
  }

  return <section className="stack">
    <PageHeader title={member.full_name} description={`${member.organization.name} · ${member.term_name}`} actions={<>
      <Button icon={ArrowLeft} tone="secondary" to={scopeLink('/committees', member.organization) + `&term=${member.term}`}>Directory</Button>
      {editable && <Button icon={Pencil} to={memberLink(id) + '/edit'}>Edit member</Button>}
    </>} />
    <Card className="stack">
      <div className="profile-card"><Avatar name={member.full_name} src={member.photo_url} />
        <div><strong>{member.full_name}</strong><div className="actions"><Badge tone={memberStatus[member.status]}>{member.status}</Badge>
          {positions.map((position) => <Badge key={position.id}>{position.designation_label}{position.wing_label ? ` · ${position.wing_label}` : ''}</Badge>)}</div></div>
      </div>
      <dl className="detail-grid">{[
        ['Mobile', member.mobile], ['WhatsApp', member.whatsapp], ['Email', member.email],
        ['Address', member.address], ['Joined', <time dateTime={member.joined_on}>{member.joined_on}</time>],
        ...(member.source_term ? [['Copied from', member.source_term]] : []),
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="preserve-lines">{value || 'Unspecified'}</dd></div>)}</dl>
      {member.photo_url && <div className="organization-logo"><ImagePreview src={member.photo_url} alt={`${member.full_name} profile photo`} /></div>}
      {editable && <div className="actions">
        {member.status === 'active' && <Button icon={ShieldOff} tone="secondary" onClick={() => setAction('deactivate')}>Deactivate</Button>}
        <Button icon={Archive} tone="danger" onClick={() => setAction('archive')}>Archive</Button>
      </div>}
    </Card>
    <Card className="stack">
      <SectionHeader title="Appointment history" />
      {member.positions.length ? <DataTable rows={member.positions} label="Appointment history" columns={[
        { key: 'designation_label', label: 'Designation', rowHeader: true, render: (item) => <>{item.designation_label}{item.is_primary && <small>Primary</small>}</> },
        { key: 'wing_label', label: 'Wing', render: (item) => item.wing_label || '—' },
        { key: 'created_at', label: 'Appointed', render: (item) => date(item.created_at) },
        { key: 'ended_at', label: 'Ended', render: (item) => item.ended_at ? date(item.ended_at) : current?.status === 'active' ? 'Current' : 'Held when term closed' },
      ]} /> : <p className="muted">No appointments recorded.</p>}
    </Card>
    {action && <ConfirmDialog title={`${action === 'archive' ? 'Archive' : 'Deactivate'} ${member.full_name}?`}
      description="Current appointments will end. The member and appointment history will be retained."
      destructive confirmLabel={action === 'archive' ? 'Archive member' : 'Deactivate member'} busy={busy}
      onConfirm={confirm} onClose={() => { setAction(null); setError(null) }}><FormError error={error} /></ConfirmDialog>}
  </section>
}

export function CommitteeMemberFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { user } = useAuth()
  const record = useData(id ? memberPath(id) : null)
  const config = useData('committees/options/')
  const organizations = useData(!id && user.role === 'zone' ? 'accounts/organizations/' : null)
  for (const result of [record, config, organizations]) {
    if (result.error) return <CommitteeError error={result.error} retry={result.reload} />
  }
  if (!config.data || id && !record.data || !id && user.role === 'zone' && !organizations.data)
    return <Skeleton label="Loading member form…" />
  const member = record.data
  const term = config.data.terms.find((item) => item.id === (member?.term ?? config.data.active_term))
  const editable = term?.status === 'active' && member?.status !== 'archived'
  if (!editable) return <Alert tone="warning">An active term is required to manage committee members. <Button to={id ? memberLink(id) : '/committees'} tone="quiet">Go back</Button></Alert>
  return <MemberForm key={id || 'create'} member={member} options={config.data} {...{ term }}
    initialScope={member?.organization ?? startingScope(user, params)} organizations={organizations.data} />
}

function MemberForm({ member, options, term, initialScope, organizations }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [scope, setScope] = useState(initialScope)
  const [error, setError] = useState(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [remove, setRemove] = useState(false)
  const [destination, setDestination] = useState(null)
  const { busy, submit } = useSubmission()
  const [initial] = useState(() => ({
    ...Object.fromEntries([...contactFields, ['address']].map(([field]) => [field, member?.[field] ?? ''])),
    joined_on: member?.joined_on ?? (options.today < term.start_date ? term.start_date : options.today > term.end_date ? term.end_date : options.today),
    positions: member ? appointmentDraft(member.positions) : [emptyPosition],
  }))
  const [draft, setDraft] = useState(initial)
  const dirty = !destination && (file || remove || JSON.stringify(draft) !== JSON.stringify(initial)
    || scope.kind !== initialScope.kind || scope.id !== initialScope.id)
  const { dialog } = useUnsaved(Boolean(dirty))
  const editingPositions = !member || member.status === 'active'
  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  useEffect(() => { if (destination) navigate(destination, { replace: true }) }, [destination, navigate])

  function onSubmit(event) {
    event.preventDefault()
    if (destination) return
    submit(async () => {
      setError(null)
      const fields = new FormData()
      Object.entries(draft).forEach(([key, value]) => {
        if (key !== 'positions' && (!member || value !== initial[key])) fields.set(key, value)
      })
      if (editingPositions && (!member || JSON.stringify(draft.positions) !== JSON.stringify(initial.positions)))
        fields.set('positions', JSON.stringify(positionPayload(draft.positions)))
      if (!member) Object.entries({ ...scopeQuery(scope), term: term.id }).forEach(([key, value]) => fields.set(key, value))
      if (file) fields.set('photo', file)
      if (remove) fields.set('remove_photo', 'true')
      try {
        const saved = await apiRequest(member ? memberPath(member.id) : 'committees/members/', { method: member ? 'PATCH' : 'POST', body: fields })
        toast({ message: 'Committee member saved.' })
        setDestination(memberLink(saved.id))
      } catch (failure) { setError(failure) }
    })
  }

  return <section className="stack">
    <PageHeader title={member ? 'Edit committee member' : 'Add committee member'} description={term.name}
      actions={<Button tone="secondary" to={member ? memberLink(member.id) : scopeLink('/committees', scope)} icon={ArrowLeft}>Back</Button>} />
    <Card><form className="stack" onSubmit={onSubmit}>
      <FormError error={error} />
      {organizations && <OrganizationSelect scope={scope} organizations={organizations} onChange={(value) => {
        if (value.kind !== scope.kind) update('positions', [emptyPosition])
        setScope(value)
      }} />}
      {member && <p className="muted">{member.organization.name}</p>}
      <div className="form-grid">{contactFields.map(([name, label, type, maxLength]) =>
        <Input key={name} {...{ name, label, type, maxLength }} value={draft[name]} required={name === 'full_name' || name === 'mobile'}
          onChange={(event) => update(name, event.target.value)} />)}
        <DateInput label="Joining date" value={draft.joined_on} min={term.start_date} max={term.end_date} required
          onChange={(event) => update('joined_on', event.target.value)} />
      </div>
      <Textarea label="Address (optional)" maxLength={6000} value={draft.address} onChange={(event) => update('address', event.target.value)} />
      <FileUpload label="Profile photo" accept="image/png,image/jpeg,image/webp" key={String(remove)} disabled={remove}
        hint="PNG, JPEG or WebP. Up to 2 MB and 2048 × 2048 pixels." onFiles={([source]) => setFile(source ?? null)} />
      {member?.photo_url && <Checkbox label="Remove current photo" checked={remove} onChange={(event) => {
        setRemove(event.target.checked); setFile(null)
      }} />}
      {!remove && (preview || member?.photo_url) && <div className="organization-logo"><ImagePreview src={preview || member.photo_url} alt="Member photo preview" /></div>}
      {editingPositions && <PositionFields options={options} kind={scope.kind} positions={draft.positions} onChange={(value) => update('positions', value)} />}
      <div className="actions"><Button type="submit" busy={busy} disabled={(member && !dirty) || !scope.id || Boolean(destination)}>Save member</Button></div>
    </form></Card>
    {dialog}
  </section>
}
