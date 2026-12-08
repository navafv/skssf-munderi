import { Eye, EyeOff, Search } from 'lucide-react'
import { useId, useState } from 'react'
import { IconButton } from './actions'
import { ActionGroup } from './layout'

export function FormField({ id: suppliedId, label, hint, error, required, children }) {
  const fallbackId = useId()
  const id = suppliedId ?? fallbackId
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined
  return <div className="form-field">
    <label htmlFor={id}>{label}{required && <span aria-hidden="true" className="required-marker"> *</span>}</label>
    {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
    {hintId && <span id={hintId} className="field-hint">{hint}</span>}
    {errorId && <span id={errorId} className="field-error" aria-live="polite">{error}</span>}
  </div>
}

function Control({ as: Tag = 'input', label, hint, error, id, required, children, className = '', ...props }) {
  return <FormField {...{ label, hint, error, id, required }}>{(attrs) => (
    <Tag {...props} {...attrs} className={`input ${className}`} required={required}
      aria-describedby={[attrs['aria-describedby'], props['aria-describedby']].filter(Boolean).join(' ') || undefined}
      aria-invalid={attrs['aria-invalid'] || props['aria-invalid']}>{children}</Tag>
  )}</FormField>
}

export function Input(props) { return <Control {...props} /> }
export function PasswordInput({ label, error, required = true, disabled, ...props }) {
  const [visible, setVisible] = useState(false)
  return <FormField {...{ label, error, required }}>{(attrs) => <div className="password-control">
    <input {...props} {...attrs} className="input" type={visible ? 'text' : 'password'} {...{ required, disabled }} />
    <IconButton label={`Toggle visibility for ${label.toLowerCase()}`} icon={visible ? EyeOff : Eye} aria-pressed={visible}
      aria-controls={attrs.id} {...{ disabled }} onClick={() => setVisible((value) => !value)} />
  </div>}</FormField>
}
export function DateInput(props) { return <Control {...props} type="date" /> }
export function DateTimeInput(props) { return <Control {...props} type="datetime-local" /> }
export function Textarea(props) { return <Control as="textarea" rows={4} {...props} /> }
export function Select(props) { return <Control as="select" {...props} /> }

export function DateRange({ label, from, through }) {
  return <fieldset className="date-range">
    {label && <legend>{label}</legend>}
    <DateInput label="From" {...from} /><DateInput label="Through" {...through} />
  </fieldset>
}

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
  return <label className="choice"><input {...props} type={type} /><span>{label}</span></label>
}
export function Checkbox(props) { return <Choice type="checkbox" {...props} /> }
export function Radio(props) { return <Choice type="radio" {...props} /> }

export function SearchField({ label = 'Search', hint, error, id, required, className = '', ...props }) {
  return <FormField {...{ label, hint, error, id, required }}>
    {(attrs) => <div className="search-field"><Search aria-hidden="true" />
      <input {...props} {...attrs} className={`input ${className}`} type="search" required={required} /></div>}
  </FormField>
}

export function FormSection({ legend, children, className = '', ...props }) {
  return <fieldset {...props} className={`form-section ${className}`}>
    <legend>{legend}</legend>{children}
  </fieldset>
}

export function FormActions(props) { return <ActionGroup className="form-actions" {...props} /> }
