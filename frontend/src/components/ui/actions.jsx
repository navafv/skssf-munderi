import { LoaderCircle } from 'lucide-react'
import { Link } from 'react-router'

const legacyTone = { quiet: 'ghost', danger: 'destructive' }

export function Button({ to, href, tone = 'primary', icon: Icon, children, className = '', type = 'button', busy = false, disabled, ...props }) {
  const content = <>{busy ? <LoaderCircle className="spin" aria-hidden="true" /> : Icon && <Icon aria-hidden="true" />}{children}</>
  const classes = `button button--${legacyTone[tone] ?? tone} ${className}`
  if ((to || href) && (disabled || busy)) return <span className={classes} role="link" aria-disabled="true"
    aria-busy={busy || undefined} aria-label={props['aria-label']}>{content}</span>
  if (to) return <Link className={classes} to={to} {...props}>{content}</Link>
  if (href) return <a className={classes} href={href} {...props}>{content}</a>
  return <button {...props} className={classes} type={type} disabled={disabled || busy} aria-busy={busy || undefined}>{content}</button>
}

export function IconButton({ label, className = '', tone = 'ghost', ...props }) {
  return <Button {...props} className={`icon-button ${className}`} tone={tone} aria-label={label} title={label} />
}

export function TextLink({ className = '', ...props }) {
  return <Link {...props} className={`text-link ${className}`} />
}
