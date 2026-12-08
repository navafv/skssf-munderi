import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from './actions'
import { ActionGroup } from './layout'

export function BrandMark() {
  return <span className="brand-mark"><img src="/icons/portal.svg" alt="" width="32" height="32" /></span>
}

export function SidebarItem({ to, label, icon: Icon, compact = false, current, disabled }) {
  if (disabled) return <span className="workspace-link" aria-disabled="true">{label}</span>
  return <Link to={to} className="workspace-link" aria-current={current ? 'page' : undefined}
    aria-label={compact ? label : undefined} title={compact ? label : undefined}>
    {Icon && <Icon aria-hidden="true" />}{!compact && <span>{label}</span>}
  </Link>
}

export function NavigationGroup({ title, compact, children }) {
  return <section className="workspace-nav-group" aria-label={title}>
    {!compact && <h2>{title}</h2>}{children}
  </section>
}

export function MobileNavItem({ icon: Icon, label, to, current, onClick, expanded }) {
  const content = <>{Icon && <Icon aria-hidden="true" />}<span>{label}</span></>
  const props = { className: 'mobile-nav-item', 'aria-current': current ? 'page' : undefined }
  return to ? <Link to={to} {...props}>{content}</Link>
    : <button type="button" {...props} onClick={onClick} aria-haspopup="dialog" aria-expanded={expanded}>{content}</button>
}

export function Breadcrumbs({ items }) {
  if (!items.length) return null
  return <nav className="breadcrumbs" aria-label="Breadcrumb"><ol>
    {items.map(({ path, label }, index) => <li key={path}>
      {index > 0 && <ChevronRight aria-hidden="true" />}
      {index === items.length - 1 ? <span aria-current="page">{label}</span> : <Link to={path}>{label}</Link>}
    </li>)}
  </ol></nav>
}

export function BackLink({ children = 'Back', ...props }) {
  return <Button tone="ghost" icon={ArrowLeft} {...props}>{children}</Button>
}

export function ViewSwitch({ value, onChange, choices, label = 'View' }) {
  return <div className="view-switch" role="group" aria-label={label}>
    {choices.map(({ value: key, label: title, icon }) => <Button key={key} icon={icon} tone="ghost"
      aria-pressed={value === key} onClick={() => onChange(key)}>{title}</Button>)}
  </div>
}

export function LinkTabs({ items, current, label }) {
  return <nav className="link-tabs" aria-label={label}>
    {items.map(({ id, to, label: title }) => <Link key={id} to={to} aria-current={id === current ? 'page' : undefined}>
      {title}
    </Link>)}
  </nav>
}

export function Pagination({ page, count, previous, next, onChange, pageSize, pageSizes, onPageSizeChange }) {
  return <nav className="pagination" aria-label="Pagination">
    <span className="pagination-count" role="status">Page {page} · {count} {count === 1 ? 'result' : 'results'}</span>
    <ActionGroup>
      {onPageSizeChange && pageSizes?.length > 0 && <label className="pagination-size">Per page
        <select className="input" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
          {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
        </select></label>}
      <Button tone="outline" icon={ChevronLeft} disabled={!previous} onClick={() => onChange(page - 1)}>Previous</Button>
      <Button tone="outline" icon={ChevronRight} disabled={!next} onClick={() => onChange(page + 1)}>Next</Button>
    </ActionGroup>
  </nav>
}
