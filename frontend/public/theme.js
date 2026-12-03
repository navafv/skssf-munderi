try {
  const theme = localStorage.getItem('skssf-theme')
  if (['light', 'dark', 'system'].includes(theme)) document.documentElement.dataset.theme = theme
} catch {
  // Storage may be disabled.
}
