import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { Button, Card, DateInput, Input, PageHeader, Skeleton } from '../components/ui'
import { configApi, configLink, sections } from '../lib/activityConfiguration'
import { apiRequest } from '../lib/api'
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
  const [form, setForm] = useState(() => ({
    name: data?.name ?? '',
    ...(wing ? { display_order: data?.display_order ?? 0 }
      : { start_date: data?.start_date ?? '', end_date: data?.end_date ?? '' }),
  }))
  const [initial] = useState(form)
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState(null)
  const { submit, busy } = useSubmission()
  const dirty = JSON.stringify(initial) !== JSON.stringify(form)
  useUnsaved(dirty && !saved)
  useEffect(() => { if (saved) navigate(configLink(section, `/${saved}`), { replace: true }) }, [navigate, saved, section])
  const change = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }))
  function save(event) {
    event.preventDefault()
    submit(async () => {
      setError(null)
      try {
        const result = await apiRequest(configApi(section, id), { method: id ? 'PATCH' : 'POST', body: form })
        setSaved(result.id)
      } catch (failure) { setError(failure) }
    })
  }
  return <section className="stack">
    <PageHeader title={`${id ? 'Edit' : 'Create'} ${sections[section].noun}`} />
    <Card><form className="stack" onSubmit={save}>
      <FormError error={error} />
      <Input label="Name" value={form.name} required maxLength={150} onChange={change('name')} />
      {wing ? <Input label="Display order" type="number" min="0" max="2147483647" value={form.display_order} onChange={change('display_order')} />
        : <div className="form-grid">
          <DateInput label="Start date" value={form.start_date} required onChange={change('start_date')} />
          <DateInput label="End date" value={form.end_date} min={form.start_date || undefined} required onChange={change('end_date')} />
        </div>}
      <div className="actions"><Button type="submit" busy={busy} disabled={Boolean(saved || id && !dirty)}>Save</Button>
        <Button to={configLink(section, id ? `/${id}` : '')} tone="secondary">Cancel</Button></div>
    </form></Card>
  </section>
}
