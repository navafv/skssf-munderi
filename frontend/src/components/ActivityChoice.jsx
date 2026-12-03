import { useState } from 'react'
import { Button, SearchField, Select } from './ui'
import { useData } from '../lib/useData'

export function ActivityChoice({ lookup, name, label, options, editor = false, value, onChange, fallbackLabel, include, extra, required, endpoint = "activities/options/", queryParams }) {
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState(null)
  const canSearch = Boolean(options?.more?.[lookup])
  const query = canSearch && search.trim()
    ? endpoint + '?' + new URLSearchParams({ ...queryParams, filter: lookup, search, ...(editor ? { editor: '1' } : {}) }) : null
  const result = useData(query, { delay: 250 })
  const visible = ((query ? result.data?.[lookup] : options?.[lookup]) ?? []).filter((item) => !include || include(item))
  const selected = String(value ?? picked?.id ?? '')
  return <div className="stack compact-stack">
    {canSearch && <SearchField label={`Find ${label.toLowerCase()}`} value={search} maxLength={150} onChange={(event) => setSearch(event.target.value)} />}
    <Select {...{ name, label, required }} value={selected} onChange={(event) => {
      const id = event.target.value
      const item = visible.find((row) => String(row.id) === id)
      setPicked(id ? { id, name: event.target.selectedOptions[0].textContent } : null)
      onChange?.(id, item)
    }}>
      <option value="">{editor ? 'Select or leave blank' : 'All'}</option>{extra}
      {selected && selected !== 'general' && !visible.some((item) => String(item.id) === selected)
        && <option value={selected}>{fallbackLabel || picked?.name || `Record #${selected}`}</option>}
      {visible.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Select>
    {query && !result.data && !result.error && <small role="status">Searching choices…</small>}
    {result.error && <Button tone="quiet" onClick={result.reload}>Retry choice search</Button>}
  </div>
}
