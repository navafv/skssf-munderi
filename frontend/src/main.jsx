import { AnnouncementDetailPage, AnnouncementFormPage, AnnouncementPage } from "./pages/Announcements"
import { NotificationsPage, RemindersPage } from "./pages/Notifications"
import { ReportsPage } from "./pages/Reports"
import { AnalyticsPage, RankingsPage } from "./pages/Analytics"
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { AppShell } from './components/AppShell'
import { ToastProvider } from './components/Toast'
import { AuthProvider } from './lib/auth'
import { BrandingProvider } from "./lib/branding"
import { ThemeProvider } from './lib/preferences'
import { AccountsPage } from './pages/AccountsPage'
import { ActivityPage } from "./pages/ActivityPage"
import { ActivityDirectoryPage } from "./pages/ActivityDirectory"
import { ActivityDetailPage } from "./pages/ActivityDetail"
import { PointsAdjustmentPage, PointsPage } from "./pages/Points"
import { ActivityFormPage } from "./pages/ActivityForm"
import { EventCalendarPage, EventDirectoryPage } from "./pages/EventDirectory"
import { EventDetailPage } from "./pages/EventDetail"
import { EventFormPage } from "./pages/EventForm"
import { ActivityConfigurationLayout, ActivityConfigDetailPage, ActivityConfigListPage } from "./pages/ActivityConfigPage"
import { ActivityConfigFormPage } from "./pages/ActivityConfigForm"
import { CommitteeConfigPage } from "./pages/CommitteeConfigPage"
import { CommitteeDirectory } from "./pages/CommitteeDirectory"
import { CommitteeMemberDetailPage, CommitteeMemberFormPage } from "./pages/CommitteeMemberPage"
import { CommitteeTransitionPage } from "./pages/CommitteeTransitionPage"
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
      { path: 'notifications', element: <NotificationsPage /> },
      { path: 'announcements', element: <AnnouncementPage /> },
      { path: 'announcements/:id', element: <AnnouncementDetailPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'rankings', element: <RankingsPage /> },
      { path: 'account', element: <AccountSettingsPage /> },
      { path: 'organization', element: <OwnOrganizationPage /> },
      { path: 'committees', element: <CommitteeDirectory /> },
      { path: 'committees/new', element: <CommitteeMemberFormPage /> },
      { path: 'committees/transition', element: <CommitteeTransitionPage /> },
      { path: 'committees/:id', element: <CommitteeMemberDetailPage /> },
      { path: 'committees/:id/edit', element: <CommitteeMemberFormPage /> },
    ] },
    { element: <ProtectedRoute organizationOnly />, children: [
      { path: "my-activities", element: <ActivityDirectoryPage /> },
      { path: "my-activities/new", element: <ActivityFormPage /> },
      { path: "my-activities/:id/correction", element: <ActivityFormPage correction /> },
      { path: "performance", element: <AnalyticsPage /> },
      { path: "my-points", element: <PointsPage /> },
      { path: "my-activities/:id/edit", element: <ActivityFormPage /> },
      { path: "my-activities/:id", element: <ActivityDetailPage /> },
      { path: 'assigned-events', element: <EventDirectoryPage assigned /> },
      { path: 'assigned-events/calendar', element: <EventCalendarPage assigned /> },
      { path: 'assigned-events/:id', element: <EventDetailPage assigned /> },
    ] },
    { element: <ProtectedRoute zoneOnly />, children: [
      { path: 'notifications/reminders', element: <RemindersPage /> },
      { path: 'announcements/new', element: <AnnouncementFormPage /> },
      { path: 'announcements/:id/edit', element: <AnnouncementFormPage /> },
      { path: "analytics", element: <AnalyticsPage zone /> },
      { path: "points", element: <PointsPage zone /> },
      { path: "points/adjust", element: <PointsAdjustmentPage /> },
      { path: "points/:id/reverse", element: <PointsAdjustmentPage /> },
      { path: "activities", element: <ActivityDirectoryPage zone /> },
      { path: "activities/:id", element: <ActivityDetailPage zone /> },
      { path: 'accounts', element: <AccountsPage /> },
      { path: 'activity', element: <ActivityPage /> },
      { path: 'events', element: <EventDirectoryPage /> },
      { path: 'events/new', element: <EventFormPage /> },
      { path: 'events/calendar', element: <EventCalendarPage /> },
      { path: 'events/:id', element: <EventDetailPage /> },
      { path: 'events/:id/edit', element: <EventFormPage /> },
      { path: 'activity-configuration', element: <Navigate to="/activity-configuration/wings" replace /> },
      { path: 'activity-configuration/:section', element: <ActivityConfigurationLayout />, children: [
        { index: true, element: <ActivityConfigListPage /> },
        { path: 'new', element: <ActivityConfigFormPage /> },
        { path: ':id', element: <ActivityConfigDetailPage /> },
        { path: ':id/edit', element: <ActivityConfigFormPage /> },
      ] },
      { path: 'committees/terms', element: <CommitteeConfigPage mode="terms" /> },
      { path: 'committees/designations', element: <CommitteeConfigPage mode="designations" /> },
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
