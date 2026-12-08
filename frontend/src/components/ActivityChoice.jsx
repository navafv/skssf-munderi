import { useState } from 'react'
import { Button, Pagination, SearchableSelect } from './ui'
import { useData } from '../lib/useData'

export function ActivityChoice({ lookup, name, label, options, editor = false, value, onChange, fallbackLabel, include, extra, required, defaultValue, error, endpoint = "activities/options/", queryParams,
  paginated = false, disabled = false, hint, emptyLabel }) {
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState(() => defaultValue ? { id: defaultValue } : null)
  const [page, setPage] = useState(1)
  const canSearch = paginated || Boolean(options?.more?.[lookup])
  const query = disabled ? null : paginated
    ? endpoint + '?' + new URLSearchParams({ ...queryParams, search, page })
    : canSearch && search.trim()
      ? endpoint + '?' + new URLSearchParams({ ...queryParams, filter: lookup, search, ...(editor ? { editor: '1' } : {}) }) : null
  const result = useData(query, { delay: search.trim() ? 250 : 0 })
  const rows = paginated ? result.data?.results : query ? result.data?.[lookup] : options?.[lookup]
  const visible = (rows ?? []).filter((item) => !include || include(item))
  const selected = String(value ?? picked?.id ?? '')
  const find = canSearch && { label: 'Find ' + label.toLowerCase(), value: search, disabled,
    onChange: (event) => { setSearch(event.target.value); setPage(1) } }
  return <SearchableSelect search={find} {...{ name, label, required, disabled, hint, error }} value={selected} onChange={(event) => {
    const id = event.target.value
    const item = visible.find((row) => String(row.id) === id)
    setPicked(id ? { id, name: event.target.selectedOptions[0].textContent } : null)
    onChange?.(id, item)
  }} footer={<>
    {query && !result.data && !result.error && <small role="status">Searching choices…</small>}
    {query && result.data && visible.length === 0 && <small className="muted">No matching choices.</small>}
    {result.error && <Button tone="quiet" onClick={() => page === 1 ? result.reload() : setPage(1)}>Retry choice search</Button>}
    {paginated && (result.data?.previous || result.data?.next) && <Pagination
      {...result.data} page={page} onChange={setPage} />}
  </>}>
      <option value="">{emptyLabel ?? (required ? 'Select a value' : editor ? 'Select or leave blank' : 'All')}</option>{extra}
      {selected && !['general', 'unassigned'].includes(selected) && !visible.some((item) => String(item.id) === selected)
        && <option value={selected}>{fallbackLabel || (picked?.id === selected && picked.name) || `Record #${selected}`}</option>}
      {visible.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
  </SearchableSelect>
}
