import { RowActions } from '../overlays'

export function PageContainer({ as: Tag = 'div', width = 'workspace', className = '', ...props }) {
  return <Tag {...props} className={`page-container page-container--${width} ${className}`} />
}

export function ActionGroup({ as: Tag = 'div', sticky = false, className = '', ...props }) {
  return <Tag {...props} className={`actions ${sticky ? 'sticky-actions' : ''} ${className}`} />
}

export function Card({ as: Tag = 'section', variant = 'surface', className = '', ...props }) {
  return <Tag {...props} className={`card card--${variant} ${className}`} />
}

export function PageHeader({ title, description, actions, secondaryActions }) {
  return <header className="page-header"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {Boolean(actions || secondaryActions) && <ActionGroup className="page-header-actions">
      {actions}
      {secondaryActions && <RowActions label="Page actions">{secondaryActions}</RowActions>}
    </ActionGroup>}</header>
}

export function SectionHeader({ title, description, actions, as: Heading = 'h2' }) {
  return <header className="section-header"><div><Heading>{title}</Heading>{description && <p>{description}</p>}</div>{actions}</header>
}

export function InformationRow({ title, description, actions, icon: Icon }) {
  return <div className="information-row">
    {Icon && <Icon className="information-icon" aria-hidden="true" />}
    <div><strong>{title}</strong>{description && <p className="muted">{description}</p>}</div>
    {actions && <ActionGroup>{actions}</ActionGroup>}
  </div>
}
