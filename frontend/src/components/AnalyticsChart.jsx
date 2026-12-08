import { Card, SectionHeader } from './ui'

function BarSeries({ title, rows, field, suffix, min, max, zero }) {
  const span = max - min || 1
  return <>
    <div className="analytics-axis" aria-hidden="true"><span>{min}{suffix}</span><span>{max}{suffix}</span></div>
    <ul aria-label={title}>{rows.map(({ row, index, value }) => {
      const position = 100 * (value - min) / span
      const text = `${row[field]}${suffix}`
      return <li key={row.id ?? `${row.label}-${index}`}>
        <span>{row.label}</span>
        <svg viewBox="0 0 100 12" preserveAspectRatio="none" className="analytics-track" aria-hidden="true">
          <title>{row.label} · {text}</title>
          <line className="analytics-zero" x1={zero} y1="0" x2={zero} y2="12" />
          <rect className={value < 0 ? 'analytics-negative' : 'analytics-positive'}
            x={Math.min(zero, position)} y="3" height="6" width={Math.abs(position - zero)} />
        </svg>
        <strong>{text}</strong>
      </li>
    })}</ul>
  </>
}

function LineSeries({ rows, count, field, suffix, min, max }) {
  const span = max - min || 1
  const y = (value) => 44 - 40 * (value - min) / span
  const x = (index) => count === 1 ? 50 : 2 + 96 * index / (count - 1)
  const points = rows.map(({ index, value }, at) =>
    `${at && rows[at - 1].index + 1 === index ? 'L' : 'M'}${x(index)} ${y(value)}`).join(' ')
  return <>
    <div className="analytics-axis"><span>Range {min}{suffix} to {max}{suffix}</span><span>Zero baseline</span></div>
    <svg className="analytics-series" viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden="true">
      <line className="analytics-zero" x1="0" y1={y(0)} x2="100" y2={y(0)} />
      <path className="analytics-line" d={points} />
      {rows.map(({ index, value, row }) => <line className="analytics-line analytics-point" key={index}
        x1={x(index)} y1={y(value)} x2={x(index) + .01} y2={y(value)}>
        <title>{row.label} · {row[field]}{suffix}</title>
      </line>)}
    </svg>
    <div className="analytics-axis" aria-hidden="true"><span>{rows[0].row.label}</span>
      {rows.length > 1 && <span>{rows.at(-1).row.label}</span>}</div>
    <details>
      <summary className="muted">Show chart values</summary>
      <ul className="analytics-values">{rows.map(({ row, index }) => <li key={index}><span>{row.label}</span>
        <strong>{row[field]}{suffix}</strong></li>)}</ul>
    </details>
  </>
}

export function AnalyticsChart({ title, description, rows, field = 'value', suffix = '', variant = 'bar' }) {
  const measured = rows.flatMap((row, index) => {
    const raw = row[field]
    const value = Number(raw)
    return raw == null || raw === '' || !Number.isFinite(value) ? [] : [{ row, index, value }]
  })
  const { min, max } = measured.reduce((range, { value }) => ({
    min: Math.min(range.min, value), max: Math.max(range.max, value),
  }), { min: 0, max: 0 })
  return <Card className="stack">
    <SectionHeader {...{ title, description }} />
    {!measured.length ? <p className="muted" role="status">No data for these filters.</p> : <figure className="analytics-chart" aria-label={title}>
      {variant === 'line' ? <LineSeries rows={measured} count={rows.length} {...{ field, suffix, min, max }} />
        : <BarSeries rows={measured} {...{ title, field, suffix, min, max }} zero={100 * -min / (max - min || 1)} />}
      {min < 0 && variant === 'bar' && <figcaption className="muted">Negative values extend left from zero.</figcaption>}
    </figure>}
  </Card>
}
