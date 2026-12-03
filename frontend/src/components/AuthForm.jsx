import { Alert } from "./ui"

export function FormError({ error }) {
  if (!error) return null
  const details = error.details
  const messages = Array.isArray(details)
    ? details
    : Object.entries(details ?? {}).flatMap(([field, value]) => {
      if (field === 'detail' || field === 'code') return []
      return (Array.isArray(value) ? value : [value]).map((item) => {
        if (typeof item !== 'string') return null
        return field === 'non_field_errors' || field === '__all__'
          ? item : `${field.replaceAll('_', ' ')}: ${item}`
      }).filter(Boolean)
    })
  return (
    <Alert tone="danger">
      {messages.length ? <ul className="list-disc pl-5">{messages.map((message, i) => (
        <li key={i}>{message}</li>
      ))}</ul> : error.message}
    </Alert>
  )
}

