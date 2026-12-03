import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { AppShell } from './components/AppShell'
import { ToastProvider } from './components/Toast'
import { AuthProvider } from './lib/auth'
import { BrandingProvider } from "./lib/branding"
import { ThemeProvider } from './lib/preferences'
import { AccountsPage } from './pages/AccountsPage'
import { ActivityPage } from "./pages/ActivityPage"
import { OrganizationDetailPage, OrganizationFormPage, OrganizationListPage, OwnOrganizationPage, ZoneSettingsPage } from "./pages/OrganizationsPage"
import { AccountSettingsPage, LoginPage, PasswordPage, ProtectedRoute } from './pages/AuthPages'
import { DashboardPage, HomePage, NotFoundPage } from './pages/PortalPages'
import './styles.css'

const router = createBrowserRouter([{
  element: <AppShell />,
  children: [
    { index: true, element: <HomePage /> },
    { path: 'login', element: <LoginPage /> },
    { element: <ProtectedRoute allowTemporary />, children: [
      { path: 'account/password', element: <PasswordPage /> },
    ] },
    { element: <ProtectedRoute />, children: [
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'account', element: <AccountSettingsPage /> },
      { path: 'organization', element: <OwnOrganizationPage /> },
    ] },
    { element: <ProtectedRoute zoneOnly />, children: [
      { path: 'accounts', element: <AccountsPage /> },
      { path: 'activity', element: <ActivityPage /> },
      { path: 'settings', element: <ZoneSettingsPage /> },
      ...['cluster', 'unit'].flatMap((kind) => [
        { path: kind + 's', element: <OrganizationListPage kind={kind} /> },
        { path: kind + 's/new', element: <OrganizationFormPage kind={kind} /> },
        { path: kind + 's/:id', element: <OrganizationDetailPage kind={kind} /> },
        { path: kind + 's/:id/edit', element: <OrganizationFormPage kind={kind} /> },
      ]),
    ] },
    { path: '*', element: <NotFoundPage /> },
  ],
}])

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <BrandingProvider><AuthProvider><RouterProvider router={router} /></AuthProvider></BrandingProvider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
)
