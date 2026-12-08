import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { carriedListOrigin, editorReturn, returnToList } from '../../lib/navigation'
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

export function BackLink({ children = 'Back', to, iconOnly, ...props }) {
  const location = useLocation()
  const navigate = useNavigate()
  const editor = editorReturn(location.state, to)
  const from = editor || returnToList(location, to)
  const pop = editor || location.state?.directlyFromList && from === location.state.portalList?.pathname + location.state.portalList?.search
  function goBack(event) {
    if (pop && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.button === 0) {
      event.preventDefault()
      navigate(-1)
    }
  }
  return <Button tone="ghost" icon={ArrowLeft} {...props} to={from} onClick={goBack}
    className={[props.className, iconOnly && 'icon-button'].filter(Boolean).join(' ')}>{iconOnly ? null : children}</Button>
}

export function ViewSwitch({ value, onChange, choices, label = 'View' }) {
  return <div className="view-switch" role="group" aria-label={label}>
    {choices.map(({ value: key, label: title, icon }) => <Button key={key} icon={icon} tone="ghost"
      aria-pressed={value === key} onClick={() => onChange(key)}>{title}</Button>)}
  </div>
}

export function LinkTabs({ items, current, label }) {
  const { state } = useLocation()
  return <nav className="link-tabs" aria-label={label}>
    {items.map(({ id, to, label: title }) => <Link key={id} to={to} state={to.startsWith('?') ? carriedListOrigin(state) : undefined} aria-current={id === current ? 'page' : undefined}>
      {title}
    </Link>)}
  </nav>
}

export function Pagination({ page, count, previous, next, onChange, pageSize, pageSizes, onPageSizeChange }) {
  if (!count && !previous && !next) return null
  return <nav className="pagination" aria-label="Pagination">
    <span className="pagination-count" role="status">Page {page} · {count?.toLocaleString('en-IN')} {count === 1 ? 'result' : 'results'}</span>
    <ActionGroup>
      {onPageSizeChange && pageSizes?.length > 0 && <label className="pagination-size">Per page
        <select className="input" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
          {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
        </select></label>}
      {(previous || next) && <>
        <Button tone="outline" icon={ChevronLeft} disabled={!previous} onClick={() => onChange(page - 1)}>Previous</Button>
        <Button tone="outline" icon={ChevronRight} disabled={!next} onClick={() => onChange(page + 1)}>Next</Button>
      </>}
    </ActionGroup>
  </nav>
}
