import { ActivityChoice } from '../ActivityChoice'

export function PointsChoice({ options, initial, endpoint, lookup, name, ...props }) {
  const fallbackLabel = options?.[lookup]?.find(({ id }) => String(id) === String(initial))?.name
  const extra = name === 'wing' ? <option value="general">General activity</option>
    : name === 'reporting_year' ? <option value="unassigned">Unassigned</option> : null
  return <ActivityChoice {...{ options, lookup, fallbackLabel, name, endpoint, extra }} defaultValue={initial} {...props} />
}
