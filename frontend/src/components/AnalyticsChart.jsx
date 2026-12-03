import { Card, EmptyState, SectionHeader } from './ui'

export function AnalyticsChart({ title, description, rows, field = 'value', suffix = '' }) {
  const values = rows.map((row) => Number(row[field]))
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const span = max - min || 1
  const zero = 100 * -min / span
  return <Card className="stack">
    <SectionHeader {...{ title, description }} />
    {!rows.length ? <EmptyState title="No data for these filters" /> : <figure className="analytics-chart">
      <div className="analytics-axis" aria-hidden="true"><span>{min}{suffix}</span><span>{max}{suffix}</span></div>
      <ul aria-label={title}>{rows.map((row, index) => {
        const value = values[index]
        const position = 100 * (value - min) / span
        const text = `${row[field]}${suffix}`
        return <li key={row.id ?? `${row.label}-${index}`}>
          <span>{row.label}</span>
          <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
            <title>{row.label} · {text}</title>
            <line className="analytics-zero" x1={zero} y1="0" x2={zero} y2="12" />
            <rect className={value < 0 ? 'analytics-negative' : 'analytics-positive'}
              x={Math.min(zero, position)} y="2" height="8" width={Math.abs(position - zero)} />
          </svg>
          <strong>{text}</strong>
        </li>
      })}</ul>
    </figure>}
  </Card>
}
