import { EventText } from './EventParts'
import { Textarea } from './ui'

export function RichTextField({ value, ...props }) {
  return <div className="stack compact-stack">
    <Textarea value={value} hint="Use # for headings, - for list items, and ** for bold text." {...props} />
    {value.trim() && <details className="config-revision">
      <summary>Formatting preview</summary>
      <EventText value={value} />
    </details>}
  </div>
}
