import { Ellipsis } from 'lucide-react'
import { Dropdown } from '../overlays'

export function PageContainer({ as: Tag = 'div', width = 'workspace', className = '', ...props }) {
  return <Tag {...props} className={`page-container page-container--${width} ${className}`} />
}

export function Stack({ as: Tag = 'div', compact = false, className = '', ...props }) {
  return <Tag {...props} className={`stack ${compact ? 'compact-stack' : ''} ${className}`} />
}

export function Grid({ as: Tag = 'div', variant = 'content', className = '', ...props }) {
  return <Tag {...props} className={`layout-grid layout-grid--${variant} ${className}`} />
}

export function ActionGroup({ as: Tag = 'div', sticky = false, className = '', ...props }) {
  return <Tag {...props} className={`actions ${sticky ? 'sticky-actions' : ''} ${className}`} />
}

export function SectionDivider() { return <hr className="section-divider" /> }

export function Card({ as: Tag = 'section', variant = 'surface', className = '', ...props }) {
  return <Tag {...props} className={`card card--${variant} ${className}`} />
}

export function PageHeader({ title, description, actions, secondaryActions }) {
  return <header className="page-header"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {(actions || secondaryActions) && <ActionGroup className="page-header-actions">
      {actions}
      {secondaryActions && <Dropdown label="Page actions" trigger={<Ellipsis aria-hidden="true" />}>{secondaryActions}</Dropdown>}
    </ActionGroup>}</header>
}

export function SectionHeader({ title, description, actions, as: Heading = 'h2' }) {
  return <header className="section-header"><div><Heading>{title}</Heading>{description && <p>{description}</p>}</div>{actions}</header>
}

export function ContentSection({ title, description, actions, children, ...props }) {
  return <Stack as="section" {...props}><SectionHeader {...{ title, description, actions }} />{children}</Stack>
}

export function StatCard({ title, value, icon: Icon, detail }) {
  return <Card className="stat-card" variant="stat">
    <dl><dt>{title}</dt><dd>{value}</dd></dl>
    {Icon && <Icon className="stat-icon" aria-hidden="true" />}
    {detail && <p className="muted">{detail}</p>}
  </Card>
}

export function SummaryCard({ title, description, children, actions }) {
  return <Card variant="summary" className="stack compact-stack">
    <SectionHeader {...{ title, description, actions }} />{children}
  </Card>
}

export function InformationRow({ title, description, actions, icon: Icon }) {
  return <div className="information-row">
    {Icon && <Icon className="information-icon" aria-hidden="true" />}
    <div><strong>{title}</strong>{description && <p className="muted">{description}</p>}</div>
    {actions && <ActionGroup>{actions}</ActionGroup>}
  </div>
}
