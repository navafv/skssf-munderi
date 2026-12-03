import { Card, EmptyState, SectionHeader } from './ui'

export function AnalyticsChart({ title, description, rows, field = 'value', suffix = '' }) {
  const measured = rows.filter((row) => row[field] != null && row[field] !== '' && Number.isFinite(Number(row[field])))
  const { min, max } = measured.reduce((range, row) => {
    const value = Number(row[field])
    return { min: Math.min(range.min, value), max: Math.max(range.max, value) }
  }, { min: 0, max: 0 })
  const span = max - min || 1
  const zero = 100 * -min / span
  return <Card className="stack">
    <SectionHeader {...{ title, description }} />
    {!measured.length ? <EmptyState title="No data for these filters" /> : <figure className="analytics-chart">
      <div className="analytics-axis" aria-hidden="true"><span>{min}{suffix}</span><span>{max}{suffix}</span></div>
      <ul aria-label={title}>{measured.map((row, index) => {
        const value = Number(row[field])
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
      {min < 0 && <figcaption className="muted">Negative values extend left from zero.</figcaption>}
    </figure>}
  </Card>
}
