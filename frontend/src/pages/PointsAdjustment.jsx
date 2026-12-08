import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { ActivityChoice } from '../components/ActivityChoice'
import { fieldError, FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { OrganizationPicker } from '../components/OrganizationPicker'
import { PointsAmount, TransactionDate, TransactionType } from '../components/points/LedgerPresentation'
import { BottomSheet } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, BackLink, Button, Card, EmptyState, FormActions, FormSection, Input, OptionList, PageContainer, PageHeader,
  Radio, SectionHeader, Select, Skeleton, Textarea, TextLink } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useBranding } from '../lib/branding'
import { canReverse, isAdjustmentAmount, organizationKinds, queryValues, transactionLink } from '../lib/points'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const endpoint = 'points/options/'
const validId = (value) => /^[1-9][0-9]{0,18}$/u.test(value || '') && BigInt(value) <= 9223372036854775807n

export function PointsAdjustmentPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const location = useLocation()
  const related = params.get('original')
  const original = id || (validId(related) ? related : '')
  const kind = params.get('organization_type')
  const organization = params.get('organization')
  const ownerKind = Object.hasOwn(organizationKinds, kind) && validId(organization) ? kind : null
  const ownerName = typeof location.state?.owner === 'string' ? location.state.owner : null
  const source = useData(original ? 'points/?transaction=' + encodeURIComponent(original) : null)
  const org = useData(!original && ownerKind && !ownerName ? `organizations/${ownerKind}/${organization}/` : null)
  const error = source.error || org.error
  if (error) return <EventError {...{ error }} retry={source.error ? source.reload : org.reload} />
  if (original && !source.data || !original && ownerKind && !ownerName && !org.data) return <Skeleton label="Loading transaction context…" />
  const row = source.data?.results[0]
  if (original && (!row || (!id && row.kind === 'reversal'))) return <EmptyState title="Transaction unavailable"
    action={<Button to="/points?view=transactions">Transaction history</Button>} />
  const owner = row ? { kind: row.organization_type, id: String(row.organization), name: row.organization_name }
    : ownerKind ? { kind: ownerKind, id: organization, name: ownerName || org.data?.name } : null
  return <PointsAdjustment key={id ? `reverse-${id}` : original || (owner ? owner.kind + '-' + owner.id : 'new')} {...{ row, owner }} reversal={Boolean(id)} />
}

function OriginalTransaction({ row }) {
  const { timezone } = useBranding()
  return <Card className="stack compact-stack">
    <SectionHeader title="Original transaction" />
    <div className="transaction-header"><div><p>{row.organization_name}</p><TransactionType {...{ row }} /></div>
      <strong><PointsAmount value={row.amount} signed /></strong></div>
    <p className="muted"><TransactionDate value={row.created_at} {...{ timezone }} /> · {row.reporting_year || 'Unassigned year'} · {row.wing || 'General activity'}</p>
    {row.reason && <p className="preserve-lines">{row.reason}</p>}
    <TextLink to={transactionLink(row.id, true)}>View original transaction</TextLink>
  </Card>
}

function AdjustmentFields({ input, set, owner, row, error, wingName, setWingName }) {
  const [chooseRelated, setChooseRelated] = useState(false)
  const related = useData(!row && chooseRelated && input.organization ? endpoint + '?' + queryValues({
    editor: '1', filter: 'activities', organization: input.organization, organization_type: input.organization_type,
  }) : null)
  const wings = useData(input.activity ? null : endpoint + '?editor=1&filter=wings')
  return <>
    {owner ? <div className="stack compact-stack"><strong>{owner.name}</strong><small className="muted">{organizationKinds[owner.kind]}</small></div> : <>
      <Select label="Organization type" value={input.organization_type} error={fieldError(error, 'organization_type')}
        onChange={(event) => set('organization_type', event.target.value)}><OptionList entries={organizationKinds} /></Select>
      <OrganizationPicker key={input.organization_type} role={input.organization_type} selected={input.organization}
        fieldError={fieldError(error, 'organization')} onSelect={(value) => set('organization', value)} />
    </>}
    <FormSection legend="Adjustment direction" className="adjustment-direction">
      <Radio label="Add points" name="direction" checked={input.direction === 'add'} onChange={() => set('direction', 'add')} />
      <Radio label="Deduct points" name="direction" checked={input.direction === 'deduct'} onChange={() => set('direction', 'deduct')} />
    </FormSection>
    <Input label="Points" required inputMode="decimal" value={input.amount} onChange={(event) => set('amount', event.target.value)}
      maxLength={10} hint="Enter a positive amount with up to two decimal places. The direction sets the sign."
      error={fieldError(error, 'amount') || (input.amount && !isAdjustmentAmount(input.amount.trim()) ? 'Enter a nonzero amount with up to seven whole digits and two decimal places.' : undefined)} />
    {row?.activity && <p className="muted">The adjustment inherits the linked activity, reporting year and Wing.</p>}
    {!row && input.organization && <div className="stack compact-stack">
      <Button tone="outline" aria-expanded={chooseRelated} onClick={() => {
        if (chooseRelated) set('activity', '')
        setChooseRelated(!chooseRelated)
      }}>{chooseRelated ? 'Use a standalone adjustment' : 'Link an activity (optional)'}</Button>
      {chooseRelated && <>
        {related.error && <EventError error={related.error} retry={related.reload} />}
        <ActivityChoice editor label="Related activity" endpoint={endpoint} lookup="activities" options={related.data}
          value={input.activity} onChange={(value) => set('activity', value)} error={fieldError(error, 'activity')}
          queryParams={{ organization: input.organization, organization_type: input.organization_type }} />
        {input.activity && <p className="muted">The activity supplies the reporting year and Wing.</p>}
      </>}
    </div>}
    {!input.activity && <>
      <ActivityChoice label="Reporting year" endpoint="reporting-years/" queryParams={{ choice: '1' }} paginated required
        value={input.reporting_year} onChange={(value) => set('reporting_year', value)} error={fieldError(error, 'reporting_year')}
        hint={row?.reporting_year ? `Match the original year · ${row.reporting_year}` : undefined} />
      {wings.error && <EventError error={wings.error} retry={wings.reload} />}
      <ActivityChoice editor label="Wing (optional)" endpoint={endpoint} lookup="wings" options={wings.data} value={input.wing}
        emptyLabel="General activity" fallbackLabel={wingName} error={fieldError(error, 'wing')}
        onChange={(value, selected) => { set('wing', value); setWingName(selected?.name || '') }}
        hint={row?.wing ? `Match the original Wing · ${row.wing}` : undefined} />
    </>}
  </>
}

function ConfirmPoints({ preview, reversal, originalAmount, wingName, busy, onClose, onConfirm }) {
  const deduction = preview.amount.startsWith('-')
  return <BottomSheet title={reversal ? 'Confirm reversal' : deduction ? 'Confirm deduction' : 'Confirm addition'}
    description={reversal ? 'The portal will post a compensating transaction and keep the original in history.' : 'Confirm the adjustment to post it to the points ledger.'}
    {...{ busy, onClose }} actions={<>
      <Button tone="outline" disabled={busy} onClick={onClose}>Back to form</Button>
      <Button tone={reversal ? 'destructive' : 'primary'} busy={busy} onClick={onConfirm}>
        {reversal ? 'Post reversal' : deduction ? 'Deduct points' : 'Add points'}
      </Button>
    </>}>
    <div className="stack">
      <div className="transaction-header"><strong>{preview.organization}</strong><strong><PointsAmount value={preview.amount} signed /></strong></div>
      <dl className="ledger-facts">
        {reversal && <div><dt>Original amount</dt><dd><PointsAmount value={originalAmount} signed /></dd></div>}
        <div><dt>Reporting year</dt><dd>{preview.reporting_year || 'Unassigned'}</dd></div>
        {wingName && <div><dt>Wing</dt><dd>{wingName}</dd></div>}
        <div><dt>Current balance · all years</dt><dd><PointsAmount value={preview.balance} /></dd></div>
        <div><dt>Resulting balance · all years</dt><dd><PointsAmount value={preview.resulting_balance} /></dd></div>
      </dl>
      <p className="preserve-lines">{preview.reason}</p>
    </div>
  </BottomSheet>
}

function PointsAdjustment({ row, owner, reversal }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [initial] = useState(() => ({
    organization_type: owner?.kind || 'cluster', organization: owner?.id || '',
    direction: 'add', amount: '', reporting_year: '', wing: '', activity: row?.activity ? String(row.activity) : '', reason: '',
  }))
  const [input, setInput] = useState(initial)
  const [wingName, setWingName] = useState('')
  const [attempt, setAttempt] = useState(null)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState(null)
  const [uncertain, setUncertain] = useState(false)
  const [posted, setPosted] = useState(null)
  const [source, setSource] = useState(row)
  const [stale, setStale] = useState(false)
  const amount = input.amount.trim()
  const dirty = JSON.stringify(initial) !== JSON.stringify(input)
  const blocked = reversal && (!canReverse(source) || stale)
  const complete = Boolean(input.reason.trim() && (reversal || (input.organization && isAdjustmentAmount(amount) && (input.activity || input.reporting_year))))
  const cancel = row ? transactionLink(row.id, true) : '/points?view=transactions'
  const title = reversal ? 'Reverse transaction' : row ? 'Post related adjustment' : 'Post points adjustment'

  useUnsaved(!posted && (dirty || uncertain))
  useEffect(() => { if (posted) navigate(transactionLink(posted, true), { replace: true }) }, [navigate, posted])

  function set(key, value) {
    if (key === 'organization' || key === 'organization_type' || key === 'activity') setWingName('')
    setInput((current) => ({
      ...current, [key]: value,
      ...(key === 'organization_type' && { organization: '', activity: '' }),
      ...(key === 'organization' && { activity: '' }),
      ...(key === 'activity' && value && { reporting_year: '', wing: '' }),
    }))
  }

  function buildAttempt() {
    const values = reversal ? { reason: input.reason.trim() } : {
      organization_type: input.organization_type, organization: input.organization,
      amount: (input.direction === 'deduct' ? '-' : '') + amount, reason: input.reason.trim(),
      ...(input.activity ? { activity: input.activity } : {
        reporting_year: input.reporting_year, ...(input.wing && { wing: input.wing }),
      }),
      ...(row && { original: String(row.id) }),
    }
    const fingerprint = JSON.stringify(values)
    return attempt?.fingerprint === fingerprint ? attempt : {
      fingerprint, body: { ...values, request_key: crypto.randomUUID() },
    }
  }

  function success(result) {
    setPosted(result.posted)
    toast({ message: reversal ? 'Reversal posted.' : 'Adjustment posted.' })
  }

  function prepare(event) {
    event?.preventDefault()
    if (posted || (!uncertain && (blocked || !complete))) return
    const request = uncertain && attempt ? attempt : buildAttempt()
    submit(async () => {
      setError(null); setAttempt(request)
      try {
        const result = await apiRequest(reversal ? `points/${row.id}/reverse/` : 'points/?preview=1',
          { method: 'POST', body: request.body })
        setUncertain(false)
        if (result.posted) success(result)
        else setPreview(result)
      } catch (failure) {
        setError(failure)
        if (uncertain && [400, 404, 409].includes(failure.status)) setUncertain(false)
        if (reversal && failure.status === 409) setStale(true)
      }
    })
  }

  function confirm() {
    if (!preview?.token || posted) return
    submit(async () => {
      try {
        const result = await apiRequest('points/', { method: 'POST', body: { token: preview.token } })
        success(result)
      } catch (failure) {
        setError(failure); setPreview(null)
        if (!failure.status || failure.status >= 500) setUncertain(true)
      }
    })
  }

  function refreshOriginal() {
    submit(async () => {
      try {
        const latest = await apiRequest('points/?transaction=' + row.id)
        setSource(latest.results[0])
        setStale(false); setError(null)
      } catch (failure) { setError(failure) }
    })
  }

  return <PageContainer as="section" width="form" className="stack points-workspace">
    <PageHeader {...{ title }} />
    {row && <OriginalTransaction row={source || row} />}
    {!reversal && owner && !row && <BackLink to="/points/adjust">Choose a different organization</BackLink>}
    {reversal && !canReverse(source) && <Alert tone="warning">This transaction is unavailable for reversal.</Alert>}
    {stale && !uncertain && <Button tone="outline" onClick={refreshOriginal} disabled={busy}>Refresh original transaction</Button>}
    {uncertain && <Alert tone="warning"><div className="stack compact-stack">
      <p>The portal has yet to confirm whether the transaction posted. Check the original request before continuing.</p>
      <Button tone="outline" onClick={() => prepare()} busy={busy}>Check transaction status</Button>
    </div></Alert>}
    <Card className="stack">
      <form className="stack" onSubmit={prepare}>
        <FormError {...{ error }} />
        <fieldset className="stack" disabled={busy || Boolean(posted) || blocked || uncertain}>
          {!reversal && <AdjustmentFields {...{ input, set, owner, row, error, wingName, setWingName }} />}
          <Textarea label={reversal ? 'Reason for reversal' : 'Reason for adjustment'} value={input.reason} required maxLength={4000}
            error={fieldError(error, 'reason')} onChange={(event) => set('reason', event.target.value)} />
        </fieldset>
        <FormActions sticky>
          <Button type="submit" busy={busy && !preview && !uncertain} disabled={!complete || blocked || uncertain || Boolean(posted)}>
            {reversal ? 'Preview reversal' : 'Preview adjustment'}
          </Button>
          <Button tone="outline" to={cancel} disabled={busy}>Cancel</Button>
        </FormActions>
      </form>
    </Card>
    {preview && !posted && <ConfirmPoints {...{ preview, reversal, busy }} originalAmount={source?.amount}
      wingName={reversal || row?.activity ? row?.wing || 'General activity' : input.activity ? 'Inherited from activity' : wingName || 'General activity'}
      onClose={() => setPreview(null)} onConfirm={confirm} />}
  </PageContainer>
}
