import { Alert } from './ui'

function validationMessages(value, field = '') {
  if (Array.isArray(value)) return value.flatMap((item) => validationMessages(item, field))
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) => {
      if (key === 'code' || key === 'detail') return []
      const name = ['non_field_errors', '__all__'].includes(key) ? field : key.replaceAll('_', ' ')
      return validationMessages(item, name)
    })
  }
  if (typeof value !== 'string') return []
  return [field ? `${field}: ${value}` : value]
}

export function fieldError(error, name) {
  return validationMessages(error?.details?.[name]).join(' ') || undefined
}

export function FormError({ error }) {
  if (!error) return null
  const messages = validationMessages(error.details)
  return (
    <Alert tone="danger">
      {messages.length ? <ul className="list-disc pl-5">{messages.map((message, i) => (
        <li key={i}>{message}</li>
      ))}</ul> : error.message}
    </Alert>
  )
}
