import { Plus, Trash2 } from 'lucide-react'
import { Button, Card, IconButton, Input, SectionHeader, Select } from './ui'

const emptyReference = { platform: 'instagram', url: '', title: '', description: '' }

export function ReferenceFields({ references, onChange, allowIncomplete = false, embedded = false }) {
  const Container = embedded ? 'section' : Card
  return <Container className="stack">
    <SectionHeader title="Reference links" description="Instagram posts and Reels open on Instagram. Other references require HTTPS."
      actions={<Button tone="secondary" icon={Plus} disabled={references.length >= 20}
        onClick={() => onChange([...references, emptyReference])}>Add link</Button>} />
    {references.map((item, index) => {
      const update = (field, value) => onChange(references.map((row, at) => at === index ? { ...row, [field]: value } : row))
      return <section key={index} className="config-revision stack">
        <SectionHeader title={`Reference ${index + 1}`} actions={<IconButton label={`Remove reference ${index + 1}`} icon={Trash2}
          onClick={() => onChange(references.filter((_, at) => index !== at))} />} />
        <div className="form-grid">
          <Select label="Platform" value={item.platform} onChange={(event) => update('platform', event.target.value)}>
            <option value="instagram">Instagram</option><option value="website">Website</option>
          </Select>
          <Input label="HTTPS URL" type="url" required={!allowIncomplete} value={item.url} maxLength={1500} onChange={(event) => update('url', event.target.value)} />
          <Input label="Link title (optional)" value={item.title ?? ''} maxLength={120} onChange={(event) => update('title', event.target.value)} />
          <Input label="Link description (optional)" value={item.description ?? ''} maxLength={240} onChange={(event) => update('description', event.target.value)} />
        </div>
      </section>
    })}
  </Container>
}
