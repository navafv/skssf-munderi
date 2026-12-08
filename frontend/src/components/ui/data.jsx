import { ArrowDown, ArrowDownUp, ArrowUp } from 'lucide-react'
import { useId } from 'react'
import { Button } from './actions'
import { EmptyState, ErrorState, Skeleton } from './feedback'
import { Select } from './forms'
import { Pagination } from './navigation'

export function DataTable({ columns, rows = [], label, rowKey = (row) => row.id, mobile = 'records',
  sort, onSort, loading, error, retry, empty, pagination }) {
  const id = useId()
  const sortColumns = onSort ? columns.filter((column) => column.sortable) : []
  if (error) return <ErrorState description={error.message} {...{ retry }} />
  if (loading && !rows.length) return <Skeleton label={`Loading ${label.toLowerCase()}…`} />
  if (!rows.length && empty) return <EmptyState {...empty} />

  return <div className="record-table" aria-busy={loading || undefined}>
    {sortColumns.length > 0 && mobile === 'records' && <div className="table-mobile-sort">
      <Select label="Sort records" value={sort?.key ? `${sort.key}:${sort.direction}` : ''}
        onChange={(event) => {
          if (!event.target.value) return
          const [key, direction] = event.target.value.split(':')
          onSort(key, direction)
        }}>
        {!sort?.key && <option value="" disabled>Choose a sort order</option>}
        {sortColumns.flatMap(({ key, label: title }) => [
          <option key={`${key}:asc`} value={`${key}:asc`}>{title} · Ascending</option>,
          <option key={`${key}:desc`} value={`${key}:desc`}>{title} · Descending</option>,
        ])}
      </Select>
    </div>}
    <div className={`table-wrap ${mobile === 'records' ? 'table-wrap--records' : ''}`}
      tabIndex={mobile === 'scroll' ? 0 : undefined} role={mobile === 'scroll' ? 'region' : undefined}
      aria-label={mobile === 'scroll' ? label : undefined}>
      <table role="table">
        <caption className="sr-only">{label}</caption>
        <thead role="rowgroup"><tr role="row">{columns.map((column, index) => {
          const active = sort?.key === column.key
          const sortable = onSort && column.sortable
          const direction = active && sort.direction === 'asc' ? 'desc' : 'asc'
          const Icon = active ? sort.direction === 'asc' ? ArrowUp : ArrowDown : ArrowDownUp
          return <th scope="col" role="columnheader" key={column.key} id={`${id}-${index}`}
            aria-sort={sortable ? active ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none' : undefined}>
            {sortable ? <>
              <Button tone="ghost" icon={Icon} onClick={() => onSort(column.key, direction)}>{column.label}</Button>
              {mobile === 'records' && <span className="table-cell-label">{column.label}</span>}
            </> : column.label}
          </th>
        })}</tr></thead>
        <tbody role="rowgroup">{rows.map((row) => <tr role="row" key={rowKey(row)}>{columns.map((column, index) => {
          const Cell = column.rowHeader ? 'th' : 'td'
          return <Cell headers={`${id}-${index}`} scope={column.rowHeader ? 'row' : undefined}
            role={column.rowHeader ? 'rowheader' : 'cell'} className={column.rowHeader ? 'table-record-title' : undefined} key={column.key}>
            {mobile === 'records' && !column.rowHeader && <span className="table-cell-label" aria-hidden="true">{column.label}</span>}
            <div className="table-cell-value">{column.render ? column.render(row) : row[column.key]}</div>
          </Cell>
        })}</tr>)}</tbody>
      </table>
    </div>
    {pagination && <Pagination {...pagination} />}
  </div>
}
