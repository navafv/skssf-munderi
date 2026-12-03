import { useState } from 'react'
import { useData } from '../lib/useData'
import { Button, Loading, Pagination, SearchableSelect } from './ui'

export function OrganizationPicker({ role, selected, label, onSelect }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [picked, setPicked] = useState({ id: selected, name: label })
  const options = useData('accounts/organizations/?' + new URLSearchParams({ role, search, page }), { delay: search ? 250 : 0 })
  const rows = options.data?.results || []

  const searchProps = { label: 'Find an organization', value: search,
    onChange: (event) => { setSearch(event.target.value); setPage(1) } }
  return <SearchableSelect search={searchProps} label="Organization" value={selected} required onChange={(event) => {
    const item = rows.find((row) => String(row.id) === event.target.value)
    if (item) setPicked({ id: event.target.value, name: item.name })
    onSelect(event.target.value)
  }} footer={<>
    {(options.data?.previous || options.data?.next) && <Pagination {...options.data} {...{ page }} onChange={setPage} />}
    {!options.data && !options.error && <Loading label="Loading organizations…" />}
    {options.data?.count === 0 && <p className="muted">No matching organizations.</p>}
    {options.error && <Button tone="secondary" onClick={() => page === 1 ? options.reload() : setPage(1)}>Retry organization search</Button>}
  </>}>
      <option value="">Select an organization</option>
      {selected && !rows.some((item) => String(item.id) === selected) &&
        <option value={selected}>{(picked.id === selected && picked.name) || `Organization #${selected}`}</option>}
      {rows.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code}){item.status === 'active' ? '' : ` · ${item.status}`}</option>)}
  </SearchableSelect>
}
