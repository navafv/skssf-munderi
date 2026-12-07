import { AlertCircle, Ban, ChevronLeft, ChevronRight, CircleCheck, Image, Inbox, LoaderCircle, Search, SlidersHorizontal, Upload } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'

export function Button({ to, href, tone = 'primary', icon: Icon, children, className = '', type = 'button', busy = false, disabled, ...props }) {
  const content = <>{busy ? <LoaderCircle className="spin" aria-hidden="true" /> : Icon && <Icon aria-hidden="true" />}{children}</>
  const classes = `button button--${tone} ${className}`
  if ((to || href) && (disabled || busy)) return <span className={classes} role="link" aria-disabled="true" aria-busy={busy || undefined} aria-label={props['aria-label']}>{content}</span>
  if (to) return <Link className={classes} to={to} {...props}>{content}</Link>
  if (href) return <a className={classes} href={href} {...props}>{content}</a>
  return <button className={classes} type={type} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>{content}</button>
}

export function IconButton({ label, ...props }) {
  return <Button className="icon-button" tone="quiet" aria-label={label} title={label} {...props} />
}

export function TextLink(props) {
  return <Link className="text-link" {...props} />
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge--${tone}`}>{children}</span>
}

export function FormField({ id: suppliedId, label, hint, error, required, children }) {
  const fallbackId = useId()
  const id = suppliedId ?? fallbackId
  const detailsId = `${id}-details`
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}{required && <span aria-hidden="true" className="required-marker"> *</span>}</label>
      {children({ id, 'aria-describedby': hint || error ? detailsId : undefined, 'aria-invalid': error ? true : undefined })}
      {(hint || error) && <span id={detailsId} className={error ? 'field-error' : 'muted'}>{error || hint}</span>}
    </div>
  )
}

function Control({ as: Tag = 'input', label, hint, error, id, required, children, ...props }) {
  return (
    <FormField {...{ label, hint, error, id, required }}>
      {(attributes) => <Tag className="input" {...attributes} {...props} required={required}>{children}</Tag>}
    </FormField>
  )
}

export function Input(props) { return <Control {...props} /> }
export function DateInput(props) { return <Control {...props} type="date" /> }
export function DateTimeInput(props) { return <Control {...props} type="datetime-local" /> }
export function Textarea(props) { return <Control as="textarea" rows={4} {...props} /> }
export function Select(props) { return <Control as="select" {...props} /> }
export function OptionList({ entries }) {
  return Object.entries(entries).map(([value, label]) => <option key={value} value={value}>{label}</option>)
}

export function SearchableSelect({ search, footer, children, ...props }) {
  return <div className="stack compact-stack">
    {search && <SearchField maxLength={150} {...search} />}
    <Select {...props}>{children}</Select>
    {footer}
  </div>
}

function Choice({ type, label, ...props }) {
  return <label className="choice"><input type={type} {...props} /><span>{label}</span></label>
}
export function Checkbox(props) { return <Choice type="checkbox" {...props} /> }
export function Radio(props) { return <Choice type="radio" {...props} /> }

export function SearchField({ label = 'Search', ...props }) {
  return (
    <FormField label={label}>
      {(attrs) => <div className="search-field"><Search aria-hidden="true" /><input className="input" type="search" {...attrs} {...props} /></div>}
    </FormField>
  )
}

export function FilterBar({ children, ...props }) {
  return <section className="card filter-panel" aria-label="Filters">
    <div className="filter-panel-label"><SlidersHorizontal aria-hidden="true" /><span>Filters</span></div>
    <form className="filter-bar" role="search" {...props}>{children}</form>
  </section>
}

export function ViewSwitch({ value, onChange, choices, label = 'View' }) {
  return <div className="view-switch" role="group" aria-label={label}>
    {choices.map(({ value: key, label: title, icon }) => <Button key={key} icon={icon} tone="quiet"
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

export function Pagination({ page, count, previous, next, onChange }) {
  return (
    <nav className="pagination" aria-label="Pagination">
      <span className="muted" role="status">Page {page} · {count} {count === 1 ? 'result' : 'results'}</span>
      <div className="actions">
        <Button tone="secondary" icon={ChevronLeft} disabled={!previous} onClick={() => onChange(page - 1)}>Previous</Button>
        <Button tone="secondary" icon={ChevronRight} disabled={!next} onClick={() => onChange(page + 1)}>Next</Button>
      </div>
    </nav>
  )
}

export function Card({ children, className = '', ...props }) {
  return <section className={`card ${className}`} {...props}>{children}</section>
}

export function PageHeader({ title, description, actions }) {
  return <header className="page-header"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="actions">{actions}</div>}</header>
}

export function SectionHeader({ title, description, actions }) {
  return <header className="section-header"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{actions}</header>
}

export function StatCard({ title, value, icon: Icon, detail }) {
  return <Card className="stat-card">{Icon && <span className="symbol"><Icon aria-hidden="true" /></span>}<dl><dt>{title}</dt><dd>{value}</dd></dl>{detail && <p className="muted">{detail}</p>}</Card>
}

export function DataTable({ columns, rows, label, rowKey = (row) => row.id }) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table>
        <caption className="sr-only">{label}</caption>
        <thead><tr>{columns.map((column) => <th scope="col" key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={rowKey(row)}>{columns.map((column) => {
          const Cell = column.rowHeader ? 'th' : 'td'
          return <Cell scope={column.rowHeader ? 'row' : undefined} key={column.key}>{column.render ? column.render(row) : row[column.key]}</Cell>
        })}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function Alert({ tone = 'info', children, action }) {
  const Icon = tone === 'danger' ? AlertCircle : tone === 'success' ? CircleCheck : AlertCircle
  return <div className={`alert alert--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}><Icon aria-hidden="true" /><div>{children}</div>{action}</div>
}

export function Loading({ label = 'Loading…' }) {
  return <span className="loading" role="status"><LoaderCircle className="spin" aria-hidden="true" />{label}</span>
}

export function Skeleton({ lines = 3, label = 'Loading…' }) {
  return <div className="card skeleton" role="status"><span className="sr-only">{label}</span>{Array.from({ length: lines }, (_, index) => <span key={index} aria-hidden="true" />)}</div>
}

export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return <Card className="state"><span className="symbol"><Icon aria-hidden="true" /></span><h2>{title}</h2>{description && <p>{description}</p>}{action}</Card>
}

export function ErrorState({ title = 'Something went wrong', description, action }) {
  return <EmptyState title={title} description={description} action={action} icon={AlertCircle} />
}

export function AccessDenied({ description = 'This workspace is available to Zone accounts.' }) {
  return <EmptyState title="Access denied" description={description} icon={Ban} action={<Button to="/dashboard" tone="secondary">Back to dashboard</Button>} />
}

export function Avatar({ name, src }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const initials = name?.trim().split(/\s+/u).slice(0, 2).map((part) => Array.from(part)[0]).join('').toLocaleUpperCase()
  return <span className="avatar" aria-hidden="true">{src && src !== failedSrc ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailedSrc(src)} /> : initials || '?'}</span>
}

export function ImagePreview({ src, alt }) {
  const [failedSrc, setFailedSrc] = useState(null)
  return (
    <div className="image-preview">
      {src && src !== failedSrc ? <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailedSrc(src)} />
        : <><Image aria-hidden="true" /><span>{alt || 'Image unavailable'}</span></>}
    </div>
  )
}

export function FileUpload({ label = 'Attachment', hint, error, onFiles, ...props }) {
  return (
    <FormField {...{ label, hint, error }}>
      {(attrs) => <div className="file-field"><Upload aria-hidden="true" /><input className="input" type="file" {...attrs} {...props} onChange={(event) => onFiles?.(Array.from(event.target.files ?? []), event.currentTarget)} /></div>}
    </FormField>
  )
}

