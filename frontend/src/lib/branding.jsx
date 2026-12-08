import { createContext, useContext, useEffect, useState } from 'react'
import { useData } from './useData'

const defaults = {
  name: 'SKSSF Munderi Zone', portal_title: 'Munderi Zone Management Portal',
  portal_description: 'A shared workspace for SKSSF Zone, Cluster and Unit teams.',
  timezone: 'Asia/Kolkata',
}
const BrandingContext = createContext(defaults)

export function BrandingProvider({ children }) {
  const { data, reload } = useData('branding/', { publicRead: true })
  const [override, setOverride] = useState(null)
  const brand = { ...defaults, ...data, ...override }
  useEffect(() => {
    document.title = brand.portal_title || defaults.portal_title
  }, [brand.portal_title])
  function updateBrand({ profile, settings }) {
    setOverride({ ...settings, name: profile.name })
    reload()
  }
  return <BrandingContext.Provider value={{ ...brand, updateBrand }}>{children}</BrandingContext.Provider>
}

export function useBranding() { return useContext(BrandingContext) }

const portalDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })

export function formatPortalDate(value) {
  if (!value) return '—'
  const day = new Date(value + 'T00:00:00Z')
  return Number.isFinite(day.getTime()) ? portalDate.format(day) : 'Invalid date'
}

export function formatActivityTime(value, timezone = defaults.timezone) {
  const options = { dateStyle: 'medium', timeStyle: 'short' }
  if (!value) return '—'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Invalid date'
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: timezone || defaults.timezone }).format(date)
}
