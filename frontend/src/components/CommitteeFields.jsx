import { Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { roleNames } from '../lib/navigation'
import { useData } from '../lib/useData'
import { OrganizationPicker } from './OrganizationPicker'
import { Alert, Badge, Button, Card, ErrorState, IconButton, Radio, SectionHeader, Select } from './ui'

export const memberStatus = { active: 'success', inactive: 'warning', archived: 'neutral' }
export const emptyPosition = { designation: '', wing: '', is_primary: true }
export const scopeQuery = (scope) => ({ organization_type: scope.kind, organization_id: scope.id })
export const memberPath = (id) => `committees/members/${id}/`
export const memberLink = (id) => `/committees/${id}`
export const scopeLink = (path, scope) => `${path}?${new URLSearchParams(scopeQuery(scope))}`

export function startingScope(user, params) {
  const kind = params?.get('organization_type')
  const id = params?.get('organization_id')
  if (user.role === 'zone' && Object.hasOwn(roleNames, kind) && id) return { kind, id }
  return { kind: user.role, id: String(user.organization.id), name: user.organization.name }
}

export function useCommitteeTransitionOptions(user, scope) {
  const config = useData('committees/options/')
  const otherOrganization = user.role === 'zone' && scope.id &&
    (scope.kind !== user.role || String(scope.id) !== String(user.organization.id))
  const scoped = useData(otherOrganization ? 'committees/options/?' + new URLSearchParams(scopeQuery(scope)) : null)
  return { config, transition: otherOrganization ? scoped : config }
}

export function OrganizationSelect({ scope, onChange }) {
  return <div className="form-grid">
    <Select label="Organization type" value={scope.kind} onChange={(event) => {
      onChange({ kind: event.target.value, id: '' })
    }}>{Object.entries(roleNames).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</Select>
    <OrganizationPicker key={scope.kind} role={scope.kind} selected={scope.id} label={scope.name}
      onSelect={(id) => onChange({ kind: scope.kind, id })} />
  </div>
}

export function CommitteeError({ error, retry }) {
  return <ErrorState description={error.message} action={retry && <Button tone="secondary" onClick={retry}>Try again</Button>} />
}

export function CommitteeSummary({ summary, scope }) {
  if (!summary) return null
  return <Card className="stack">
    <SectionHeader title="Committee" actions={<Button to={scopeLink('/committees', scope)} tone="secondary">Open committee directory</Button>} />
    {summary.term ? <div className="actions">{summary.term}<Badge tone="success">{summary.active} active</Badge><Badge>{summary.total} total</Badge></div>
      : <p className="muted">There is no active committee term.</p>}
  </Card>
}

export function appointmentDraft(positions) {
  return positions.filter((item) => !item.ended_at).sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((item) => ({ designation: String(item.designation), wing: String(item.wing ?? ''),
      wing_label: item.wing_label, is_primary: item.is_primary }))
}

export function positionPayload(positions) {
  return positions.map((item) => ({
    designation: item.designation, wing: item.wing || null, is_primary: item.is_primary,
  }))
}

export function PositionFields({ positions, onChange, options, kind, disabled = false }) {
  const id = useId()
  function update(index, values) { onChange(positions.map((item, at) => index === at ? { ...item, ...values } : item)) }
  const configured = options.designations.some((item) => item.is_active && item[`for_${kind}`])
  return <fieldset className="stack" disabled={disabled}>
    <legend className="font-semibold">Appointments</legend>
    {!configured && <Alert tone="warning">No active designations are configured for this organization type.</Alert>}
    {positions.map((position, index) => (
      <div key={index} className="committee-position">
        <Select label="Designation" required value={position.designation} onChange={(event) => update(index, { designation: event.target.value })}>
          <option value="">Select a designation</option>
          {options.designations.filter((item) => String(item.id) === position.designation || (item.is_active && item[`for_${kind}`])).map((item) =>
            <option key={item.id} value={item.id}>{item.name}{item.single_holder ? ' · Single holder' : ''}{item.is_active ? '' : ' · Inactive'}</option>)}
        </Select>
        <Select label="Wing (optional)" value={position.wing} onChange={(event) => update(index, { wing: event.target.value })}>
          <option value="">No wing</option>
          {position.wing && !options.wings.some((item) => String(item.id) === position.wing) &&
            <option value={position.wing}>{position.wing_label || 'Previous wing'} · Inactive</option>}
          {options.wings.filter((item) => item.is_active || String(item.id) === position.wing).map((item) =>
            <option key={item.id} value={item.id}>{item.name}{item.is_active ? '' : ' · Inactive'}</option>)}
        </Select>
        <Radio label="Primary" name={id} checked={position.is_primary} onChange={() =>
          onChange(positions.map((item, at) => ({ ...item, is_primary: index === at })))} />
        <IconButton label="Remove appointment" icon={Trash2} disabled={positions.length === 1} onClick={() => {
          const next = positions.filter((_, at) => index !== at)
          if (!next.some((item) => item.is_primary)) next[0] = { ...next[0], is_primary: true }
          onChange(next)
        }} />
      </div>
    ))}
    <div><Button tone="secondary" icon={Plus} disabled={positions.length >= 20} onClick={() =>
      onChange([...positions, { ...emptyPosition, is_primary: false }])}>Add designation</Button></div>
  </fieldset>
}
