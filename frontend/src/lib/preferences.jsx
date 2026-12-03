import { createContext, useContext, useEffect, useState } from 'react'

export const THEME_KEY = 'skssf-theme'
const ThemeContext = createContext(null)
export const themes = ['system', 'light', 'dark']

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'system')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem(THEME_KEY, theme) } catch { /* Storage can be disabled. */ }
  }, [theme])
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>
}

export function useTheme() { return useContext(ThemeContext) }
