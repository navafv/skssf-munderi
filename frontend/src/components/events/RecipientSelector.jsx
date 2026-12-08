import { useCallback, useEffect, useState } from 'react'
import { EventError } from '../EventParts'
import { OrganizationPicker } from '../OrganizationPicker'
import { Button, Checkbox, EmptyState, FormSection, Pagination, SearchField, Skeleton } from '../ui'
import { useData } from '../../lib/useData'

const kinds = { cluster: 'Clusters', unit: 'Units' }
const recipientLimit = 2000

export function RecipientSelector({ type, selection, onChange, disabled = false, limitPerKind = recipientLimit, labels, onLoaded }) {
  const [preferred, setPreferred] = useState('cluster')
  const [known, setKnown] = useState({})
  const kind = type === 'both' ? preferred : type
  const groups = type === 'both' ? Object.keys(kinds) : [kind]
  const selectedCount = groups.reduce((count, group) => count + selection[group + '_ids'].length, 0)
  const remember = useCallback((rows) => {
    onLoaded?.(kind, rows)
    setKnown((current) => ({ ...current, ...Object.fromEntries(rows.map((row) => [`${kind}-${row.id}`, row.name])) }))
  }, [kind, onLoaded])
  return <section className="stack compact-stack" aria-label="Selected recipients">
    <div className="event-recipient-heading">
      {type === 'both' && <div className="actions" role="group" aria-label="Organization type">
        {groups.map((group) => <Button key={group} tone={kind === group ? 'primary' : 'outline'}
          aria-pressed={kind === group} onClick={() => setPreferred(group)} disabled={disabled}>
          {kinds[group]} ({selection[group + '_ids'].length})
        </Button>)}
      </div>}
      <p aria-live="polite">{selectedCount} selected</p>
    </div>
    <EligibleRecipients key={kind} picked={selection[kind + '_ids']} {...{ kind, disabled, remember, limitPerKind }}
      onPick={(ids) => onChange({ ...selection, [kind + '_ids']: ids })} />
    {groups.map((group) => {
      const key = group + '_ids'
      if (!selection[key].length) return null
      return <details key={group} className="event-selected-recipients">
        <summary>{kinds[group]} selected ({selection[key].length})</summary>
        <ul>{selection[key].map((id) => {
          const label = known[`${group}-${id}`] || labels?.[group]?.[id]?.name || `${group === 'cluster' ? 'Cluster' : 'Unit'} #${id}`
          return <li key={id}><span>{label}</span>
            <Button tone="ghost" disabled={disabled} aria-label={`Remove ${label}`}
              onClick={() => onChange({ ...selection, [key]: selection[key].filter((value) => value !== id) })}>Remove</Button>
          </li>
        })}</ul>
      </details>
    })}
  </section>
}

function EligibleRecipients({ kind, picked, onPick, remember, disabled, limitPerKind }) {
  const [search, setSearch] = useState('')
  const [parentOpen, setParentOpen] = useState(false)
  const [parent, setParent] = useState(null)
  const [page, setPage] = useState(1)
  const query = new URLSearchParams({ choice: 'eligible', search, page, ...(parent && { cluster: parent.id }) })
  const { data, error, reload } = useData(`organizations/${kind}/?` + query, { delay: search.trim() ? 250 : 0 })
  const rows = data?.results ?? []
  const chosen = new Set(picked)
  const pageSelected = rows.length > 0 && rows.every(({ id }) => chosen.has(id))
  const toAdd = rows.filter(({ id }) => !chosen.has(id))
  const limit = picked.length >= limitPerKind

  useEffect(() => { if (data?.results.length) remember(data.results) }, [data, remember])

  function toggle(row, checked) {
    onPick(checked ? [...picked, row.id] : picked.filter((id) => id !== row.id))
  }
  function pageToggle() {
    if (pageSelected) {
      const visible = new Set(rows.map(({ id }) => id))
      onPick(picked.filter((id) => !visible.has(id)))
    } else {
      onPick([...picked, ...toAdd.map(({ id }) => id)])
    }
  }

  return <div className="stack compact-stack">
    <SearchField label={`Find ${kinds[kind].toLowerCase()}`} value={search} maxLength={150} disabled={disabled}
      onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
    {kind === 'unit' && <div className="stack compact-stack">
      <Button tone="ghost" className="event-filter-toggle" aria-expanded={parentOpen} onClick={() => setParentOpen(!parentOpen)} disabled={disabled}>
        {parent ? `Parent Cluster · ${parent.name}` : 'Filter by parent Cluster'}
      </Button>
      {parentOpen && <OrganizationPicker role="cluster" label="Parent Cluster" accountAssignment="active" required={false} emptyLabel="All eligible Clusters"
        selected={parent ? String(parent.id) : ''} selectedOption={parent} onSelect={(_, option) => { setParent(option || null); setPage(1); setParentOpen(false) }} />}
    </div>}
    {error && <EventError error={error} retry={() => page === 1 ? reload() : setPage(1)} />}
    {!data && !error && <Skeleton label="Loading eligible organizations…" lines={2} />}
    {data?.count === 0 && <EmptyState title="No eligible organizations match" />}
    {rows.length > 0 && <FormSection legend={`Eligible ${kinds[kind]}`} className="event-recipient-options">
      <Button tone="outline" disabled={disabled || (!pageSelected && picked.length + toAdd.length > limitPerKind)} onClick={pageToggle}>
        {pageSelected ? 'Clear selections on this page' : `Select all on this page (${rows.length})`}
      </Button>
      {rows.map((row) => <Checkbox key={row.id} label={row.name + (row.cluster__name ? ` · ${row.cluster__name}` : '')}
        checked={chosen.has(row.id)} disabled={disabled || limit && !chosen.has(row.id)} onChange={(event) => toggle(row, event.target.checked)} />)}
      <Pagination {...data} {...{ page }} onChange={setPage} />
    </FormSection>}
    {limit && <p className="muted">The selection limit is {limitPerKind} {kinds[kind].toLowerCase()}.</p>}
  </div>
}
