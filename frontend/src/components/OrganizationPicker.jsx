import { useState } from 'react'
import { useData } from '../lib/useData'
import { Button, Loading, Pagination, SearchableSelect } from './ui'

export function OrganizationPicker({ role, selected, label = 'Organization', onSelect, accountAssignment, selectedOption,
  required = true, emptyLabel = 'Select an organization', fieldError, name }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [picked, setPicked] = useState(null)
  const query = new URLSearchParams({ choice: accountAssignment === 'active' ? 'eligible' : 'all', search, page })
  const options = useData(`organizations/${role}/?` + query, { delay: search ? 250 : 0 })
  const rows = options.data?.results || []
  const current = selectedOption || (picked?.id === selected ? picked : null)
  const activeOnly = accountAssignment === 'active'

  const searchProps = { label: 'Search ' + (role === 'cluster' ? 'Clusters' : 'Units'), value: search,
    onChange: (event) => { setSearch(event.target.value); setPage(1) } }
  return <SearchableSelect search={searchProps} {...{ label, name, required }} error={fieldError} value={selected} onChange={(event) => {
    const item = rows.find((row) => String(row.id) === event.target.value)
    if (item) setPicked({ ...item, id: event.target.value })
    onSelect(event.target.value, item)
  }} footer={<>
    {(options.data?.previous || options.data?.next) && <Pagination {...options.data} {...{ page }} onChange={setPage} />}
    {!options.data && !options.error && <Loading label="Loading organizations…" />}
    {options.data?.count === 0 && <p className="muted">No matching organizations.</p>}
    {options.error && <Button tone="secondary" onClick={() => page === 1 ? options.reload() : setPage(1)}>Retry organization search</Button>}
  </>}>
      <option value="">{emptyLabel}</option>
      {selected && !rows.some((item) => String(item.id) === selected) &&
        <option value={selected} disabled={activeOnly && current?.eligible_for_active_account !== true}>
          {current?.name || `Organization #${selected}`}
          {current?.eligible_for_active_account === false ? ' · unavailable for active accounts' : ''}
        </option>}
      {rows.map((item) => <option key={item.id} value={item.id}>{item.name}{item.status === 'active' ? '' : ` · ${item.status}`}
        {accountAssignment && item.status === 'active' && !item.eligible_for_active_account ? ' · parent inactive' : ''}</option>)}
  </SearchableSelect>
}
