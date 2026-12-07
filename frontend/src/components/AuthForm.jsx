import { Alert } from './ui'

const nonField = new Set(['non_field_errors', '__all__'])
const diagnostics = new Set(['traceback', 'stack', 'exception', 'debug'])

function isEnvelopeMetadata(key, value) {
  if (diagnostics.has(key)) return true
  if (key === 'code') return typeof value === 'string' && /^[a-z][a-z0-9_]*$/u.test(value)
  return ['status', 'status_code'].includes(key) && (typeof value === 'number' ||
    typeof value === 'string' && /^[1-5][0-9]{2}$/u.test(value))
}

function safeMessage(value) {
  if (typeof value !== 'string') return ''
  const message = value.trim()
  return /^(?:\[object Object\]|undefined|null)$/u.test(message) ||
    /Traceback \(most recent call last\)|^\s+at .+\(.+:\d+:\d+\)\s*$/mu.test(message) ? '' : message
}

function validationMessages(value, field = '', depth = 0) {
  if (depth > 12) return []
  if (Array.isArray(value)) return value.flatMap((item, index) =>
    validationMessages(item, item != null && typeof item === 'object' ? `${field}[${index + 1}]` : field, depth + 1))
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) => {
      if (depth === 0 && !field && isEnvelopeMetadata(key, item)) return []
      const general = nonField.has(key) || (depth === 0 && !field && ['detail', 'message', 'errors'].includes(key))
      const name = general ? field : [field, key.replaceAll('_', ' ')].filter(Boolean).join(' › ')
      return validationMessages(item, name, depth + 1)
    })
  }
  const text = safeMessage(value)
  return text ? [{ field, text }] : []
}

function displayMessages(entries) {
  const contextMessages = new Set(entries.filter(({ field }) => field).map(({ text }) => text))
  const contextualized = entries
    .filter(({ field, text }) => field || !contextMessages.has(text))
    .map(({ field, text }) => field ? `${field}: ${text}` : text)
  return [...new Set(contextualized)]
}

export function fieldError(error, name) {
  if (error?.status >= 500) return undefined
  const entries = validationMessages(error?.details?.[name], '', 1)
  return displayMessages(entries).join(' ') || undefined
}

export function FormError({ error }) {
  if (!error) return null
  const messages = error.status >= 500 ? [] : displayMessages(validationMessages(error.details))
  const fallback = error.status >= 500 ? 'The portal could not complete this request.'
    : safeMessage(error.message ?? error) || 'The portal could not complete this request. Try again.'
  return (
    <Alert tone="danger">
      {messages.length ? <ul className="list-disc pl-5">{messages.map((message) => (
        <li key={message}>{message}</li>
      ))}</ul> : fallback}
    </Alert>
  )
}
