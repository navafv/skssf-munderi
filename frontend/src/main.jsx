import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { AuthProvider } from './lib/auth'
import { AccountsPage } from './pages/AccountsPage'
import { AccountSettingsPage, LoginPage, PasswordPage, ProtectedRoute } from './pages/AuthPages'
import { DashboardPage, HomePage, NotFoundPage } from './pages/PortalPages'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="login" element={<LoginPage />} />
            <Route element={<ProtectedRoute allowTemporary />}>
              <Route path="account/password" element={<PasswordPage />} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="account" element={<AccountSettingsPage />} />
            </Route>
            <Route element={<ProtectedRoute zoneOnly />}>
              <Route path="accounts" element={<AccountsPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
