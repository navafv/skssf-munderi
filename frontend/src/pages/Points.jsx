import { ArrowLeft, Plus, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ActivityChoice } from '../components/ActivityChoice'
import { activityLink } from '../components/ActivityParts'
import { FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Badge, Button, Card, DataTable, DateInput, EmptyState, FilterBar, Input, PageHeader, Pagination, SearchField, Select,
  Skeleton, StatCard, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { OptionList } from '../components/ui'

const endpoint = 'points/options/'
const references = [
  ['activity', 'Activity', 'activities'], ['event', 'Assigned event', 'events'], ['wing', 'Wing', 'wings'], ['category', 'Category', 'categories'],
  ['term', 'Committee term', 'terms'], ['reporting_period', 'Reporting period', 'periods'],
]
const types = { award: 'Approval award', add: 'Manual addition', deduct: 'Manual deduction', reversal: 'Reversal' }
const kindLabels = { cluster: 'Cluster', unit: 'Unit' }
const windowLabels = { awards: 'Approval awards', late_deductions: 'Late deductions applied', additions: 'Manual additions', deductions: 'Manual deductions', reversals: 'Reversals', net: 'Net points' }

export function PointsPage({ zone = false }) {
  const [params, setParams] = useSearchParams()
  const root = zone ? '/points' : '/my-points'
  const { timezone } = useBranding()
  const options = useData(endpoint)
  const { data, error, reload } = useData('points/?' + params)
  const page = Number(params.get('page')) || 1
  const defaults = Object.fromEntries(params)
  const columns = [
    { key: 'reference', label: 'Transaction', rowHeader: true, render: (row) => <>
      <Badge tone={row.kind === 'deduct' ? 'warning' : 'neutral'}>{row.kind_label}</Badge>
      <small className="preserve-lines">{row.reference}</small>
      {zone && <small>#{row.id} · {row.actor}</small>}
      {row.reversed && <Badge>Reversed</Badge>}
    </> },
    ...(zone ? [{ key: 'owner', label: 'Organization', render: (row) => <>
      <Button tone="quiet" to={root + '?' + new URLSearchParams({ [row.organization_type]: row.organization })}>
        {row.organization_name}</Button>
      <small>{kindLabels[row.organization_type]} · {row.organization_code}{row.parent_cluster && ` · ${row.parent_cluster}`}</small>
    </> }] : []),
    { key: 'details', label: 'Activity and period', render: (row) => <>
      {row.activity && <Button tone="quiet" to={activityLink(row.activity, zone)}>{row.activity_reference}{row.revision && ` · Revision ${row.revision}`}</Button>}
      <small>{[row.term, row.reporting_period, row.wing || 'General', row.category].filter(Boolean).join(' · ')}</small>
    </> },
    { key: 'amount', label: 'Points', render: (row) => <strong>{row.amount}</strong> },
    { key: 'reason', label: 'Reason', render: (row) => <>
      <span className="preserve-lines">{row.reason}</span>
      {row.original && <Button tone="quiet" to={root + '?transaction=' + row.original}>View original transaction</Button>}
    </> },
    { key: 'created_at', label: 'Posted', render: (row) => formatActivityTime(row.created_at, timezone) },
    ...(zone ? [{ key: 'reverse', label: 'Actions', render: (row) => ['add', 'deduct'].includes(row.kind) && !row.reversed
      ? <Button to={`/points/${row.id}/reverse`} tone="secondary" icon={RotateCcw}>Reverse</Button>
      : row.kind === 'award' && !row.reversed && <Button to={activityLink(row.activity, true)} tone="quiet">Open review</Button> }] : []),
  ]
  const filterFields = [...references, ...(zone ? [['cluster', 'Cluster', 'clusters'], ['unit', 'Unit', 'units']] : [])]
  return <section className="stack">
    <PageHeader title={data?.organization ? `${data.organization.name} points statement` : zone ? 'Points Management' : 'My Points'}
      description={data?.organization ? `${kindLabels[data.organization.kind]} · ${data.organization.code}` : 'Approval awards, manual adjustments and reversals.'}
      actions={zone && <Button to="/points/adjust" icon={Plus}>Post adjustment</Button>} />
    {zone && <div className="actions" aria-label="Organization views">
      <Button to={root} tone="secondary">All organizations</Button>
      <Button to={root + '?organization_type=cluster'} tone="secondary">Clusters</Button>
      <Button to={root + '?organization_type=unit'} tone="secondary">Units</Button>
    </div>}
    {data && <div className="event-metrics">{Object.entries(windowLabels).map(([key, title]) =>
      <StatCard key={key} title={title} value={data.summary[key]} detail={params.size > Number(params.has('page')) ? 'Matching transactions' : undefined} />)}</div>}
    {options.error && <EventError error={options.error} retry={options.reload} />}
    {defaults.transaction && <Alert>Viewing one transaction. <Button tone="quiet" to={root}>View all transactions</Button></Alert>}
    <FilterBar key={[...params].filter(([key]) => key !== 'page').map((pair) => pair.join('=')).join('&')}
      onSubmit={(event) => {
        event.preventDefault()
        setParams([...new FormData(event.currentTarget)].filter(([, value]) => value))
      }}>
      <SearchField name="search" defaultValue={defaults.search} label="Search transactions" placeholder="Reference, organization or reason" maxLength={150} />
      <Select label="Transaction type" name="kind" defaultValue={defaults.kind}><option value="">All types</option><OptionList entries={types} /></Select>
      {zone && <Select label="Organization type" name="organization_type" defaultValue={defaults.organization_type}>
        <option value="">Both types</option><OptionList entries={kindLabels} /></Select>}
      {filterFields.map(([name, label, lookup]) => <FilterChoice key={name} {...{ name, label, lookup, endpoint }}
        initial={defaults[name]} options={options.data} />)}
      <DateInput label="Posted from" name="from" defaultValue={defaults.from} />
      <DateInput label="Posted through" name="through" defaultValue={defaults.through} />
      <Select label="Sort by" name="sort" defaultValue={defaults.sort}>
        <OptionList entries={{ '-created_at': 'Newest first', created_at: 'Oldest first', '-amount': 'Most points', amount: 'Fewest points' }} /></Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    {error && <EventError error={error} retry={reload} />}
    {!data && !error && <Skeleton label="Loading points ledger…" />}
    {data?.count === 0 && <EmptyState title="No matching transactions" />}
    {data?.count > 0 && <Card className="directory">
      <DataTable columns={columns} rows={data.results} label="Points history" />
      <Pagination {...data} page={page} onChange={(next) => setParams({ ...defaults, page: next })} />
    </Card>}
  </section>
}

function FilterChoice({ initial, ...props }) {
  const [value, setValue] = useState(initial || '')
  return <ActivityChoice {...props} value={value} onChange={setValue}
    fallbackLabel={props.options?.[props.lookup]?.find((item) => String(item.id) === value)?.name}
    extra={props.name === 'wing' ? <option value="general">General activity</option> : null} />
}

const blank = {
  organization_type: 'cluster', organization: '', term: '', reporting_period: '', wing: '',
  category: '', activity: '', original: '', amount: '', reason: '',
}

export function PointsAdjustmentPage() {
  const { id } = useParams()
  return <PointsAdjustment key={id || 'new'} id={id} />
}

function PointsAdjustment({ id }) {
  const reversal = Boolean(id)
  const navigate = useNavigate()
  const toast = useToast()
  const [input, setInput] = useState(blank)
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState(null)
  const [posted, setPosted] = useState(null)
  const { busy, submit } = useSubmission()
  const options = useData(reversal ? null : endpoint + '?editor=1')
  const periods = useData(!reversal && input.term ? endpoint + '?editor=1&filter=periods&term=' + input.term : null)
  const related = useData(!reversal && input.organization ? endpoint + '?' + new URLSearchParams({
    editor: '1', filter: 'activities', organization: input.organization, organization_type: input.organization_type,
  }) : null)
  const transaction = useData(reversal ? 'points/?transaction=' + id : null)
  const source = transaction.data?.results[0]
  const fields = reversal ? ['reason'] : Object.keys(blank)
  // Keep decimal input as exact text. Trim the reason as the server does.
  const dirty = fields.some((field) => String(input[field] ?? '').trim() !== blank[field])
  const { dialog } = useUnsaved(!posted && dirty)
  useEffect(() => { if (posted) navigate('/points?transaction=' + posted, { replace: true }) }, [navigate, posted])

  function update(key, value) {
    setRequestKey(crypto.randomUUID())
    setInput((current) => ({ ...current, [key]: value, ...(key === 'term' ? { reporting_period: '', activity: '' } : {}),
      ...(key === 'organization_type' ? { organization: '', activity: '' } : {}), ...(key === 'organization' ? { activity: '' } : {}) }))
  }

  function makePreview(event) {
    event.preventDefault()
    submit(async () => {
      setError(null)
      const values = reversal ? { reason: input.reason } : Object.fromEntries(Object.entries(input).filter(([, value]) => value !== ''))
      try {
        const result = await apiRequest(reversal ? `points/${id}/reverse/preview/` : 'points/preview/',
          { method: 'POST', body: { ...values, request_key: requestKey } })
        if (result.posted) setPosted(result.posted)
        else setPreview(result)
      } catch (failure) { setError(failure) }
    })
  }

  function post() {
    submit(async () => {
      setError(null)
      try {
        const result = await apiRequest('points/post/', { method: 'POST', body: { token: preview.token } })
        toast({ message: reversal ? 'Reversal posted.' : 'Adjustment posted.' })
        setPosted(result.posted)
      } catch (failure) { setError(failure) }
    })
  }

  const choice = (key, label, lookup, extra) => <ActivityChoice {...{ label, lookup, endpoint }}
    options={options.data} value={input[key]} onChange={(value) => update(key, value)} editor {...extra} />
  const blocked = reversal && (!source || source.reversed || !['add', 'deduct'].includes(source.kind))
  return <section className="stack">
    <PageHeader title={reversal ? 'Reverse a manual transaction' : 'Post a points adjustment'}
      actions={<Button to={source ? '/points?transaction=' + source.id : '/points'} tone="secondary" icon={ArrowLeft}>Points management</Button>} />
    {reversal && transaction.error && <EventError error={transaction.error} retry={transaction.reload} />}
    {reversal && !transaction.data && !transaction.error && <Skeleton label="Loading the original transaction…" />}
    {reversal && transaction.data && blocked && <Alert tone="warning">This transaction is unavailable for manual reversal.</Alert>}
    {source && <Alert>{source.reference} · {source.organization_name} · {source.amount} points</Alert>}
    {[options, periods, related].map((item, index) => item.error && <EventError key={index} error={item.error} retry={item.reload} />)}
    {!blocked && <Card className="stack">
      <form className="stack" onSubmit={makePreview}>
        {!preview && <FormError error={error} />}
        <fieldset className="stack" disabled={busy || Boolean(posted)}>
          {!reversal && <div className="form-grid">
            <Select label="Organization type" value={input.organization_type} onChange={(event) => update('organization_type', event.target.value)}>
              <OptionList entries={kindLabels} />
            </Select>
            {choice('organization', kindLabels[input.organization_type], input.organization_type + 's', { required: true, key: input.organization_type })}
            {choice('term', 'Committee term', 'terms', { required: true })}
            {choice('reporting_period', 'Reporting period', 'periods', { required: true, options: periods.data, queryParams: { term: input.term }, key: input.term })}
            {choice('wing', 'Wing (optional)', 'wings')}
            {choice('category', 'Category (optional)', 'categories')}
            {choice('activity', 'Activity (optional)', 'activities', { options: related.data, key: input.organization,
              queryParams: { organization: input.organization, organization_type: input.organization_type } })}
            <Input label="Original transaction ID (optional)" type="number" min="1" step="1" value={input.original}
              onChange={(event) => update('original', event.target.value)} />
            <Input label="Points to add or deduct" hint="Enter a negative number to deduct points." type="number" required step="0.01"
              value={input.amount} onChange={(event) => update('amount', event.target.value)} />
          </div>}
          <Textarea label="Reason" required maxLength={4000} value={input.reason}
            onChange={(event) => update('reason', event.target.value)} />
        </fieldset>
        <div><Button type="submit" busy={busy}>Preview {reversal ? 'reversal' : 'adjustment'}</Button></div>
      </form>
    </Card>}
    {preview && <ConfirmDialog title={reversal ? 'Confirm reversal' : 'Confirm points adjustment'} confirmLabel="Post transaction"
      destructive={reversal} busy={busy} onClose={() => { setPreview(null); setError(null) }} onConfirm={post}>
      <div className="stack">
        <FormError error={error} />
        <strong>{preview.organization} · {preview.organization_code}</strong>
        <dl className="detail-grid">{[['Existing balance', preview.balance], ['Transaction', preview.amount], ['Resulting balance', preview.resulting_balance]]
          .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <p className="preserve-lines">{preview.reason}</p>
      </div>
    </ConfirmDialog>}
    {dialog}
  </section>
}
