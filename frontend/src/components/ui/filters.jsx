import { SlidersHorizontal } from 'lucide-react'
import { useEffect, useId, useState, useSyncExternalStore } from 'react'
import { BottomSheet } from '../overlays'
import { Button } from './actions'
import { ActionGroup, Grid } from './layout'

const mobileFilterQuery = '(width < 37.5rem)'

function subscribe(listener) {
  const query = window.matchMedia(mobileFilterQuery)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

function mobile() { return window.matchMedia(mobileFilterQuery).matches }

export function AdvancedFilters({ children, label = 'Advanced filters' }) {
  return <details className="advanced-filters">
    <summary>{label}</summary>
    <Grid variant="form">{children}</Grid>
  </details>
}

export function FilterBar({ children, label = 'Filters', activeFilters = [], onClear, onSubmit, mobileSheet = false, collapsible = false, ...props }) {
  const [open, setOpen] = useState(false)
  const narrow = useSyncExternalStore(subscribe, mobile, () => false)
  const id = useId()
  const sheet = mobileSheet && narrow
  useEffect(() => { setOpen(false) }, [sheet])
  const active = activeFilters.length > 0
  const form = <form {...props} className="filter-bar" role="search" aria-label={label} onSubmit={(event) => {
    const applied = onSubmit?.(event)
    if (applied !== false && (sheet || collapsible)) setOpen(false)
  }}>{children}</form>

  return <section className="filter-panel" aria-labelledby={id}>
    <div className="filter-top">
      <div className="filter-panel-label" id={id}>
        {sheet || collapsible ? <Button icon={SlidersHorizontal} tone="outline" onClick={() => setOpen((value) => !value)}
          aria-expanded={open} aria-haspopup={sheet ? "dialog" : undefined}>
          {label}{active ? ` (${activeFilters.length})` : ''}
        </Button> : <><SlidersHorizontal aria-hidden="true" /><span>{label}</span></>}
      </div>
      {active && <ActionGroup className="filter-applied" aria-label="Applied filters">
        {activeFilters.map(({ key, label: title, value }) => <span className="filter-chip" key={key}>{title} · {value}</span>)}
        {onClear && <Button tone="ghost" onClick={() => { onClear(); if (collapsible) setOpen(false) }}>Clear filters</Button>}
      </ActionGroup>}
    </div>
    {sheet ? open && <BottomSheet title={label} onClose={() => setOpen(false)}>{form}</BottomSheet> : !collapsible || open ? form : null}
  </section>
}
