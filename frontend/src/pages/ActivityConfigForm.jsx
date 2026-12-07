import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { useToast } from '../components/Toast'
import { Alert, Button, Card, Checkbox, DateInput, FileUpload, ImagePreview, Input, PageHeader, SectionHeader, Select, Skeleton, Textarea } from '../components/ui'
import { activityTypes, configApi, configLink, isPolicy, lateModes, periodTypes, pointModes, requestFields, scopes, scoringDefaults, sections, settingLabels, submissionDefaults } from '../lib/activityConfiguration'
import { apiRequest } from '../lib/api'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { ConfigError } from './ActivityConfigPage'
import { OptionList } from '../components/ui'

export function ActivityConfigFormPage() {
  const { section, id } = useParams()
  const families = section === 'periods' ? 'terms' : section === 'scoring' && !id ? 'wings,categories' : null
  const options = useData(families ? 'activity-config/options/?' + new URLSearchParams({ families }) : null)
  const record = useData(id ? configApi(section, id) : null)
  if (options.error || record.error) {
    const source = options.error ? options : record
    return <ConfigError error={source.error} reload={source.reload} />
  }
  if ((families && !options.data) || (id && !record.data))
    return <Skeleton label="Loading configuration form…" />
  if (record.data && !isPolicy(section) &&
    (record.data.status === 'archived' || section === 'periods' && record.data.status !== 'open')) {
    return <Alert tone="warning">This configuration is read-only. <Button tone="quiet" to={configLink(section, `/${id}`)}>Return to details</Button></Alert>
  }
  return <ConfigForm key={`${section}-${id || 'new'}`} section={section} record={record.data} options={options.data} />
}

function draftFor(section, record, options) {
  const name = record?.name ?? ''
  if (section === 'periods') {
    return { name, term: String(record?.term ?? options.terms.find((term) => term.status === 'active')?.id ?? ''),
      period_type: record?.period_type ?? 'monthly', start_date: record?.start_date ?? '', end_date: record?.end_date ?? '' }
  }
  if (isPolicy(section)) {
    const defaults = section === 'scoring' ? scoringDefaults : submissionDefaults
    const settings = { ...defaults, ...record?.settings }
    return {
      name, activity_type: record?.activity_type ?? 'assigned', is_active: record?.is_active ?? true,
      scope: record?.scope ?? 'general', wing: String(record?.wing ?? ''), category: String(record?.category ?? ''),
      settings,
    }
  }
  return { name, code: record?.code ?? '', description: record?.description ?? '',
    color: record?.color ?? '', display_order: record?.display_order ?? 0 }
}

function buildPolicy(section, draft, record) {
  let settings = { ...draft.settings }
  if (section === 'scoring') {
    const eligible = draft.activity_type === 'assigned' || settings.eligible
    settings = {
      eligible, mode: eligible ? settings.mode : null,
      fixed_points: eligible && settings.mode === 'fixed' ? settings.fixed_points : null,
      max_points: eligible && settings.mode === 'reviewer' ? settings.max_points : null,
      late_deduction: eligible && settings.late_deduction !== '' ? settings.late_deduction : null,
    }
  } else {
    if (draft.activity_type === 'independent') {
      delete settings.late_policy
      delete settings.grace_days
    } else if (settings.late_policy !== 'grace') settings.grace_days = null
    if (!settings.require_photos) settings.min_photos = 0
  }
  const common = { name: draft.name, is_active: draft.is_active, settings }
  return record ? { ...common, expected_version: record.version } : {
    ...common, activity_type: draft.activity_type,
    wing: draft.scope === 'wing' ? draft.wing : null, category: draft.scope === 'category' ? draft.category : null,
  }
}

function ConfigForm({ section, record, options }) {
  const meta = sections[section]
  const policy = isPolicy(section)
  const toast = useToast()
  const navigate = useNavigate()
  const { busy, submit } = useSubmission()
  const [initial] = useState(() => draftFor(section, record, options))
  const [draft, setDraft] = useState(initial)
  const [failure, setFailure] = useState(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [remove, setRemove] = useState(false)
  const [destination, setDestination] = useState(null)
  const dirty = !destination && Boolean(file || remove || JSON.stringify(initial) !== JSON.stringify(draft))
  const { dialog } = useUnsaved(dirty)
  const back = configLink(section, record ? `/${record.id}` : '')
  const term = section === 'periods' ? options.terms.find((item) => String(item.id) === draft.term) : null
  const termLocked = section === 'periods' && Boolean(record) && record.term_locked !== false
  const update = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }))
  function changeActivityType(value) {
    setDraft((previous) => ({
      ...previous, activity_type: value,
      settings: section === 'submissions' && value === 'independent'
        ? { ...previous.settings, late_policy: submissionDefaults.late_policy, grace_days: submissionDefaults.grace_days }
        : previous.settings,
    }))
  }
  const setting = (key, value) => setDraft((previous) => ({ ...previous, settings: { ...previous.settings, [key]: value } }))

  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  useEffect(() => { if (destination) navigate(destination, { replace: true }) }, [destination, navigate])

  function save(event) {
    event.preventDefault()
    if (destination || record && !dirty) return
    submit(async () => {
      setFailure(null)
      let body = policy ? buildPolicy(section, draft, record) : draft
      if (section === 'periods' && record) {
        body = Object.fromEntries(Object.entries(draft).filter(([field, value]) =>
          value !== initial[field] && (field !== 'term' || !termLocked)))
      }
      if (section === 'wings') {
        body = new FormData()
        Object.entries(draft).forEach(([key, value]) => body.set(key, value))
        if (file) body.set('logo', file)
        if (remove) body.set('remove_logo', 'true')
      }
      try {
        const result = await apiRequest(configApi(section, record?.id), { method: record ? 'PATCH' : 'POST', body })
        toast({ message: policy ? `Revision ${result.version} saved.` : 'Configuration saved.' })
        setDestination(configLink(section, `/${result.id}`))
      } catch (exception) { setFailure(exception) }
    })
  }

  const title = record ? (policy ? 'Create policy revision' : `Edit ${meta.noun}`) : `Create ${meta.noun}`
  return <section className="stack">
    <PageHeader {...{ title }} description={record?.name || meta.description}
      actions={<Button to={back} tone="secondary" icon={ArrowLeft}>Back</Button>} />
    <Card>
      <form className="stack" onSubmit={save}>
        <FormError error={failure} />
        <Input label="Name" value={draft.name} required maxLength={150} onChange={(event) => update('name', event.target.value)} />
        {section === 'periods' && <>
          {!options.terms.length && <Alert tone="warning">Create a committee term before adding a reporting period.
            <Button tone="quiet" to="/committees/terms">Committee terms</Button></Alert>}
          {termLocked && <Alert>{record.term_locked
            ? 'Linked records protect this committee term. Create a new reporting period to use a different term.'
            : 'Reload the editor to check whether this period can move to another committee term.'}</Alert>}
          <div className="form-grid">
            <Select label="Committee term" required disabled={termLocked} value={draft.term} onChange={(event) => update('term', event.target.value)}>
              <option value="">Select a term</option>
              {termLocked && !term && <option value={draft.term}>{record.term_name}</option>}
              {options.terms.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.start_date} to {item.end_date}</option>)}
            </Select>
            <Select label="Period type" value={draft.period_type} onChange={(event) => update('period_type', event.target.value)}>
              <OptionList entries={periodTypes} />
            </Select>
            <DateInput label="Start date" value={draft.start_date} min={term?.start_date} max={term?.end_date} required
              onChange={(event) => update('start_date', event.target.value)} />
            <DateInput label="End date" value={draft.end_date} min={draft.start_date || term?.start_date} max={term?.end_date} required
              onChange={(event) => update('end_date', event.target.value)} />
          </div>
        </>}
        {!policy && section !== 'periods' && <>
          <div className="form-grid">
            <Input label="Code" value={draft.code} required maxLength={32} pattern="[a-zA-Z0-9_\-]+"
              hint="Letters, numbers, hyphens and underscores." onChange={(event) => update('code', event.target.value)} />
            <Input label="Colour (optional)" value={draft.color} maxLength={7} placeholder="#146447" pattern="#[0-9a-fA-F]{6}"
              onChange={(event) => update('color', event.target.value)} />
            <Input label="Display order" type="number" required min={0} max={2147483647} value={draft.display_order}
              onChange={(event) => update('display_order', event.target.value)} />
          </div>
          <Textarea label="Description" maxLength={6000} value={draft.description} onChange={(event) => update('description', event.target.value)} />
        </>}
        {section === 'wings' && <>
          <FileUpload label="Wing logo" key={String(remove)} disabled={remove} accept="image/png,image/jpeg,image/webp"
            hint="PNG, JPEG or WebP. Up to 2 MB and 2048 × 2048 pixels." onFiles={([source]) => setFile(source ?? null)} />
          {record?.logo_url && <Checkbox label="Remove current logo" checked={remove} onChange={(event) => {
            setRemove(event.target.checked); setFile(null)
          }} />}
          {!remove && (preview || record?.logo_url) && <div className="organization-logo">
            <ImagePreview src={preview || record.logo_url} alt="Wing logo preview" />
          </div>}
        </>}
        {policy && <>
          {record ? <p className="muted">{activityTypes[record.activity_type]} · {scopes[record.scope]}{record.wing_name || record.category_name ? ` · ${record.wing_name || record.category_name}` : ''} · Based on revision {record.version}</p>
            : <div className="form-grid">
              <Select label="Activity type" value={draft.activity_type} onChange={(event) => changeActivityType(event.target.value)}>
                <OptionList entries={activityTypes} />
              </Select>
              {section === 'scoring' && <Select label="Default scope" value={draft.scope} onChange={(event) => update('scope', event.target.value)}>
                <OptionList entries={scopes} />
              </Select>}
              {draft.scope === 'wing' && <Select label="Wing" required value={draft.wing} onChange={(event) => update('wing', event.target.value)}>
                <option value="">Select an active wing</option>{options.wings.map((item) =>
                  <option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>}
              {draft.scope === 'category' && <Select label="Category" required value={draft.category} onChange={(event) => update('category', event.target.value)}>
                <option value="">Select an active category</option>{options.categories.map((item) =>
                  <option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>}
            </div>}
          <Checkbox label="Active default" checked={draft.is_active} onChange={(event) => update('is_active', event.target.checked)} />
          {section === 'scoring' ? <ScoringFields {...{ draft, setting }} /> : <SubmissionFields settings={draft.settings} {...{ setting }}
            latePolicyApplicable={record?.late_policy_applicable ?? (draft.activity_type === 'assigned')} />}
        </>}
        <div className="actions"><Button type="submit" busy={busy}
          disabled={Boolean(destination) || Boolean(record && !dirty) || (section === 'periods' && !options.terms.length)}>
          {policy && record ? 'Save new revision' : 'Save configuration'}
        </Button></div>
      </form>
    </Card>
    {dialog}
  </section>
}

export function ScoringFields({ draft, setting, allowNonScoring = false }) {
  const settings = draft.settings
  const canChoose = allowNonScoring || draft.activity_type === 'independent'
  const eligible = !canChoose || settings.eligible
  const amount = settings.mode === 'reviewer' ? 'max_points' : 'fixed_points'
  return <section className="stack">
    <SectionHeader title="Points configuration" />
    {canChoose && <Checkbox label="Eligible for points" checked={settings.eligible}
      onChange={(event) => setting('eligible', event.target.checked)} />}
    {eligible && <div className="form-grid">
      <Select label="Scoring mode" required value={settings.mode || ''} onChange={(event) => setting('mode', event.target.value)}>
        <option value="">Select a mode</option><OptionList entries={pointModes} />
      </Select>
      {settings.mode && <Input key={amount} label={settingLabels[amount]} type="number" min={0} max={10000} step=".01"
        required value={settings[amount] ?? ''} onChange={(event) => setting(amount, event.target.value)} />}
      <Input label="Late deduction (optional)" type="number" min={0} max={settings[amount] == null || settings[amount] === '' ? 10000 : settings[amount]} step=".01"
        value={settings.late_deduction ?? ''} onChange={(event) => setting('late_deduction', event.target.value)} />
    </div>}
  </section>
}

export function SubmissionFields({ settings, setting, latePolicyApplicable = true }) {
  const limits = [
    ...(settings.require_photos ? [['min_photos', 1, 20]] : []), ['max_photos', 0, 20],
    ['max_attachments', settings.require_documents ? 1 : 0, 10], ['max_photo_mb', 1, 2], ['max_attachment_mb', 1, 2],
  ]
  return <section className="stack">
    <SectionHeader title="Required submission fields" description="Fields without a check are optional." />
    <div className="form-grid">{Object.entries(requestFields).map(([key, label]) =>
      <Checkbox key={key} label={label} checked={settings[key]} onChange={(event) => {
        if (key === 'require_photos' && event.target.checked && !Number(settings.min_photos)) setting('min_photos', 1)
        setting(key, event.target.checked)
      }} />)}</div>
    <SectionHeader title="Attachment limits" />
    <div className="form-grid">{limits.map(([key, min, max]) =>
      <Input key={key} label={settingLabels[key]} type="number" {...{ min, max }} step="1" required value={settings[key]}
        onChange={(event) => setting(key, event.target.value)} />)}</div>
    <SectionHeader title={latePolicyApplicable ? 'Late submissions and revisions' : 'Revisions'}
      description={!latePolicyApplicable ? 'Independent activities have no submission deadline.' : undefined} />
    <div className="form-grid">
      {latePolicyApplicable && <>
        <Select label="Late-submission policy" value={settings.late_policy} onChange={(event) => setting('late_policy', event.target.value)}>
          <OptionList entries={lateModes} />
        </Select>
        {settings.late_policy === 'grace' && <Input label="Grace period in days" type="number" min={1} max={365} required step="1"
          value={settings.grace_days ?? ''} onChange={(event) => setting('grace_days', event.target.value)} />}
      </>}
      <Checkbox label="Allow corrections" checked={settings.allow_corrections} onChange={(event) => setting('allow_corrections', event.target.checked)} />
      <Checkbox label="Allow resubmission" checked={settings.allow_resubmission} onChange={(event) => setting('allow_resubmission', event.target.checked)} />
    </div>
  </section>
}
