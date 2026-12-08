import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { fieldError, FormError } from '../components/AuthForm'
import { BackLink, Button, Card, DateInput, FormActions, FormSection, Input, PageContainer, PageHeader, Skeleton } from '../components/ui'
import { configApi, configLink, sections } from '../lib/activityConfiguration'
import { useToast } from '../components/Toast'
import { apiRequest } from '../lib/api'
import { editorReturn } from '../lib/navigation'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { ConfigError } from './ActivityConfigPage'

export function ActivityConfigFormPage() {
  const { section, id } = useParams()
  const { data, error, reload } = useData(id ? configApi(section, id) : null)
  if (error) return <ConfigError {...{ error, reload }} />
  if (id && !data) return <Skeleton label="Loading record…" />
  return <ConfigForm key={section + (id || '')} {...{ section, id, data }} />
}

function ConfigForm({ section, id, data }) {
  const wing = section === 'wings'
  const navigate = useNavigate()
  const { state } = useLocation()
  const toast = useToast()
  const [form, setForm] = useState(() => ({
    name: data?.name ?? '',
    ...(wing ? { display_order: String(data?.display_order ?? 0) }
      : { start_date: data?.start_date ?? '', end_date: data?.end_date ?? '' }),
  }))
  const [initial] = useState(form)
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState(null)
  const { submit, busy } = useSubmission()
  const dirty = JSON.stringify(initial) !== JSON.stringify(form)
  useUnsaved(dirty && !saved)
  useEffect(() => {
    if (!saved) return
    const detail = configLink(section, `/${saved}`)
    if (editorReturn(state, detail)) navigate(-1)
    else navigate(detail, { replace: true, state })
  }, [navigate, saved, section, state])
  const change = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }))
  function save(event) {
    event.preventDefault()
    submit(async () => {
      setError(null)
      try {
        const result = await apiRequest(configApi(section, id), { method: id ? 'PATCH' : 'POST', body: form })
        setSaved(result.id)
        toast({ message: wing ? 'Wing saved.' : 'Reporting year saved.' })
      } catch (failure) { setError(failure) }
    })
  }
  const cancel = configLink(section, id && !state?.directlyFromList ? `/${id}` : '')
  if (data?.status === 'archived') return <PageContainer width="form" className="stack">
    <PageHeader title={data.name} actions={<BackLink to={cancel}>Wing details</BackLink>} />
    <p role="status">This archived Wing is read-only.</p>
  </PageContainer>
  return <PageContainer as="section" width="form" className="stack office-workspace">
    <PageHeader title={`${id ? 'Edit' : 'New'} ${sections[section].noun}`} actions={<BackLink to={cancel}>Back</BackLink>} />
    <Card><form className="stack" onSubmit={save}>
      <FormError error={error} />
      <fieldset className="stack" disabled={busy}>
        <Input label={wing ? 'Wing name' : 'Reporting-year name'} value={form.name} required maxLength={150}
          error={fieldError(error, 'name')} onChange={change('name')} />
        {wing ? <Input label="Display order" type="number" min="0" max="2147483647" required value={form.display_order}
          error={fieldError(error, 'display_order')} onChange={change('display_order')} />
          : <FormSection legend="Reporting dates">
            <div className="form-grid">
              <DateInput label="Start date" value={form.start_date} required error={fieldError(error, 'start_date')} onChange={change('start_date')} />
              <DateInput label="End date" value={form.end_date} min={form.start_date || undefined} required
                error={fieldError(error, 'end_date')} onChange={change('end_date')} />
            </div>
          </FormSection>}
      </fieldset>
      <FormActions><Button type="submit" busy={busy} disabled={Boolean(saved || id && !dirty)}>Save {sections[section].noun}</Button>
        <BackLink to={cancel} tone="outline" disabled={busy}>Cancel</BackLink></FormActions>
    </form></Card>
  </PageContainer>
}
