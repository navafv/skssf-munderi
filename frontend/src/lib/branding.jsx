import { createContext, useContext, useEffect, useState } from 'react'
import { useData } from './useData'

const defaults = {
  name: 'SKSSF Munderi Zone', portal_title: 'Munderi Zone Management Portal',
  portal_description: 'A shared workspace for SKSSF Zone, Cluster and Unit teams.',
  timezone: 'Asia/Kolkata',
}
const BrandingContext = createContext(defaults)

function channels(hex) { return hex.slice(1).match(/../g).map((value) => parseInt(value, 16)) }
function luminance(rgb) {
  return rgb.map((value) => value / 255).map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
    .reduce((total, value, index) => total + value * [.2126, .7152, .0722][index], 0)
}

function accessibleColor(hex, reference, dark) {
  const background = luminance(channels(reference))
  const original = channels(hex)
  for (let step = 0; step <= 20; step += 1) {
    const candidate = original.map((value) => Math.round(value + ((dark ? 255 : 0) - value) * step / 20))
    const light = luminance(candidate)
    if ((Math.max(light, background) + .05) / (Math.min(light, background) + .05) >= 5)
      return `rgb(${candidate.join(' ')})`
  }
  return dark ? '#fff' : '#000'
}

export function BrandingProvider({ children }) {
  const { data, reload } = useData('branding/', { publicRead: true })
  const [override, setOverride] = useState(null)
  const brand = { ...defaults, ...data, ...override }
  useEffect(() => {
    document.title = brand.portal_title || defaults.portal_title
    const style = document.documentElement.style
    if (/^#[a-f\d]{6}$/i.test(brand.brand_color ?? '')) {
      style.setProperty('--configured-light', accessibleColor(brand.brand_color, '#e4f5ec', false))
      style.setProperty('--configured-dark', accessibleColor(brand.brand_color, '#203e34', true))
    } else {
      style.removeProperty('--configured-light')
      style.removeProperty('--configured-dark')
    }
  }, [brand.brand_color, brand.portal_title])
  function updateBrand({ profile, settings }) {
    setOverride({ ...settings, name: profile.name, logo_url: profile.logo_url })
    reload()
  }
  return <BrandingContext.Provider value={{ ...brand, updateBrand }}>{children}</BrandingContext.Provider>
}

export function useBranding() { return useContext(BrandingContext) }

export function formatActivityTime(value, timezone = defaults.timezone) {
  const options = { dateStyle: 'medium', timeStyle: 'short' }
  if (!value) return '—'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Invalid date'
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: timezone || defaults.timezone }).format(date)
}
