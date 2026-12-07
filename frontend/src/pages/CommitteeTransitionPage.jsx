import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { appointmentDraft, CommitteeError, emptyPosition, OrganizationSelect, PositionFields, positionPayload, scopeLink, scopeQuery, startingScope, useCommitteeTransitionOptions } from '../components/CommitteeFields'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Badge, Button, Card, Checkbox, EmptyState, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

export function CommitteeTransitionPage() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [scope, setScope] = useState(() => startingScope(user, params))
  const { config, transition } = useCommitteeTransitionOptions(user, scope)
  const [previous, setPrevious] = useState('')
  const [selected, setSelected] = useState({})
  const [filters, setFilters] = useState({ page: 1, search: '' })
  const [failure, setFailure] = useState(null)
  const [preview, setPreview] = useState(null)
  const [done, setDone] = useState(false)
  const { busy, submit } = useSubmission()
  const items = Object.values(selected)
  const { confirm, dialog } = useUnsaved(Boolean(items.length && !done))
  const sourceIds = transition.data?.transition_source_term_ids ?? []
  const previousTerms = (transition.data?.terms ?? []).filter((term) => sourceIds.includes(term.id))
  const active = transition.data?.terms.find((term) => term.id === transition.data.active_term)
  const sourceValid = Boolean(scope.id && active && previousTerms.some((term) => String(term.id) === previous))
  const list = useData(sourceValid ? 'committees/members/?' + new URLSearchParams({
    ...scopeQuery(scope), ...filters, term: previous, status: 'active', sort: 'name',
  }) : null)
  const back = scopeLink('/committees', scope)
  useEffect(() => { if (done) navigate(back, { replace: true }) }, [back, done, navigate])

  function changeSource(change) {
    confirm(() => {
      setSelected({}); setPreview(null); setFailure(null)
      setFilters((value) => ({ ...value, page: 1 }))
      change()
    })
  }

  function toggle(member) {
    setSelected((old) => {
      const next = { ...old }
      if (next[member.id]) delete next[member.id]
      else {
        const draft = appointmentDraft(member.positions)
        next[member.id] = { member, positions: draft.length ? draft : [emptyPosition] }
      }
      return next
    })
  }

  function makePreview(event) {
    event.preventDefault()
    if (!sourceValid) return
    submit(async () => {
      setFailure(null)
      const body = {
        ...scopeQuery(scope), source_term: previous, target_term: active.id,
        members: items.map(({ member, positions }) => ({ member: member.id, positions: positionPayload(positions) })),
      }
      try {
        const result = await apiRequest('committees/transition/preview/', { method: 'POST', body })
        setPreview({ ...result, body })
      } catch (exception) { setFailure(exception) }
    })
  }

  function commit() {
    if (!sourceValid) return
    submit(async () => {
      setFailure(null)
      try {
        const result = await apiRequest('committees/transition/confirm/', {
          method: 'POST', body: { ...preview.body, token: preview.token },
        })
        toast({ message: `${result.copied} committee members copied into the active term.` })
        setPreview(null); setDone(true)
      } catch (exception) { setFailure(exception) }
    })
  }

  if (config.error) return <CommitteeError error={config.error} retry={config.reload} />
  if (!config.data) return <Skeleton label="Loading transition workspace…" />
  return <section className="stack">
    <PageHeader title="Copy committee members" description={active ? `Destination term: ${active.name}` : undefined}
      actions={<Button to={back} tone="secondary" icon={ArrowLeft}>Directory</Button>} />
    {user.role === 'zone' && <Card><OrganizationSelect scope={scope} onChange={(next) => changeSource(() => setScope(next))} /></Card>}
    {scope.id && transition.error && <CommitteeError error={transition.error} retry={transition.reload} />}
    {scope.id && !transition.data && !transition.error && <Skeleton label="Checking eligible terms…" />}
    {scope.id && transition.data && (previousTerms.length ? <Card className="stack">
      <Select label="Source term" value={sourceValid ? previous : ''} onChange={(event) => {
        const value = event.target.value
        changeSource(() => setPrevious(value))
      }}><option value="">Select a previous term</option>
        {previousTerms.map((term) => <option key={term.id} value={term.id}>{term.name} · {term.status}</option>)}</Select>
    </Card> : <EmptyState title="Member copying is unavailable"
      description={transition.data.transition_unavailable_reason || 'No eligible source term is available.'} />)}
    {sourceValid && <Card className="stack">
      <SectionHeader title="Select members" description="Select up to 50 members per transition." />
      <form className="actions" onSubmit={(event) => {
        event.preventDefault()
        const { search } = Object.fromEntries(new FormData(event.currentTarget))
        setFilters({ search, page: 1 })
      }}><SearchField name="search" label="Search source members" maxLength={150} /><Button type="submit" tone="secondary">Search</Button></form>
      {list.error && <CommitteeError error={list.error} retry={list.reload} />}
      {!list.data && !list.error && <Skeleton label="Loading source members…" />}
      {list.data?.results.length === 0 && <p className="muted">No matching source members.</p>}
      {list.data?.results.map((member) => <Checkbox key={member.id} checked={Boolean(selected[member.id])}
        disabled={busy || (!selected[member.id] && items.length >= 50)} onChange={() => toggle(member)}
        label={`${member.full_name} · ${member.positions.map((position) => position.designation_label).join(', ')}`} />)}
      {list.data?.count > 0 && <Pagination {...list.data} page={filters.page} onChange={(page) => setFilters({ ...filters, page })} />}
    </Card>}
    {sourceValid && items.length > 0 && <form className="stack" onSubmit={makePreview}>
      <SectionHeader title="Review selections" actions={<Badge>{items.length} selected</Badge>} />
      {!preview && <FormError error={failure} />}
      {items.map(({ member, positions }) => <Card className="stack" key={member.id}>
        <SectionHeader title={member.full_name} actions={<Button tone="quiet" disabled={busy} onClick={() => toggle(member)}>Remove member</Button>} />
        <PositionFields {...{ positions }} options={config.data} kind={scope.kind} disabled={busy} onChange={(value) => setSelected((old) => ({
          ...old, [member.id]: { member, positions: value },
        }))} />
      </Card>)}
      <div><Button type="submit" busy={busy}>Preview transition</Button></div>
    </form>}
    {sourceValid && preview && <ConfirmDialog title="Confirm committee transition"
      description={`${preview.source} → ${preview.target} · ${preview.organization}`} confirmLabel="Copy members"
      busy={busy} onConfirm={commit} onClose={() => { setPreview(null); setFailure(null) }}>
      <FormError error={failure} />
      <ul className="affected-list">{preview.members.map((row) => <li key={row.member}><strong>{row.name}</strong>
        <p className="muted">{row.positions.map((position) => position.designation + (position.wing ? ` (${position.wing})` : '')).join(', ')} · Joins {row.joined_on}</p></li>)}</ul>
    </ConfirmDialog>}
    {dialog}
  </section>
}
