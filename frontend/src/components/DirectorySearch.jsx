import { useLocation, useSearchParams } from 'react-router'
import { Button, SearchField } from './ui'

export function useDirectoryQuery(defaults) {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const values = Object.fromEntries(Object.entries(defaults).map(([field, value]) => [field, params.get(field) ?? value]))
  const page = Number(values.page)
  values.page = Number.isSafeInteger(page) && page > 0 ? page : 1

  function update(fields) {
    const next = new URLSearchParams(params)
    for (const [field, value] of Object.entries(fields)) {
      if (!Object.hasOwn(defaults, field)) continue
      if (!value || value === defaults[field]) next.delete(field)
      else next.set(field, String(value))
    }
    if (next.toString() !== params.toString()) setParams(next, { replace: true, state })
  }

  return { values, update, clear: () => update(defaults) }
}

export function DirectorySearch({ label, placeholder, value, onSearch }) {
  return <div className="directory-search">
    <SearchField {...{ label, placeholder, value }} maxLength={150} onChange={(event) => onSearch(event.target.value)} />
    {value && <Button tone="ghost" onClick={() => onSearch('')}>Clear search</Button>}
  </div>
}
