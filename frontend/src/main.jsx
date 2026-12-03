import { lazy, StrictMode } from 'react'
import { RouteError } from './components/RouteError'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { AppShell } from './components/AppShell'
import { ToastProvider } from './components/Toast'
import { AuthProvider } from './lib/auth'
import { BrandingProvider } from "./lib/branding"
import { ThemeProvider } from './lib/preferences'
import { AccountSettingsPage, LoginPage, PasswordPage, ProtectedRoute } from './pages/AuthPages'
import { DashboardPage, HomePage, NotFoundPage } from './pages/PortalPages'
import './styles.css'

const page = (load, name) => lazy(async () => ({ default: (await load())[name] }))
const AnnouncementDetailPage = page(() => import('./pages/Announcements'), 'AnnouncementDetailPage')
const AnnouncementFormPage = page(() => import('./pages/Announcements'), 'AnnouncementFormPage')
const AnnouncementPage = page(() => import('./pages/Announcements'), 'AnnouncementPage')
const NotificationsPage = page(() => import('./pages/Notifications'), 'NotificationsPage')
const RemindersPage = page(() => import('./pages/Notifications'), 'RemindersPage')
const ReportsPage = page(() => import('./pages/Reports'), 'ReportsPage')
const AnalyticsPage = page(() => import('./pages/Analytics'), 'AnalyticsPage')
const RankingsPage = page(() => import('./pages/Analytics'), 'RankingsPage')
const AccountsPage = page(() => import('./pages/AccountsPage'), 'AccountsPage')
const ActivityPage = page(() => import('./pages/ActivityPage'), 'ActivityPage')
const ActivityDirectoryPage = page(() => import('./pages/ActivityDirectory'), 'ActivityDirectoryPage')
const ActivityDetailPage = page(() => import('./pages/ActivityDetail'), 'ActivityDetailPage')
const PointsAdjustmentPage = page(() => import('./pages/Points'), 'PointsAdjustmentPage')
const PointsPage = page(() => import('./pages/Points'), 'PointsPage')
const ActivityFormPage = page(() => import('./pages/ActivityForm'), 'ActivityFormPage')
const EventCalendarPage = page(() => import('./pages/EventDirectory'), 'EventCalendarPage')
const EventDirectoryPage = page(() => import('./pages/EventDirectory'), 'EventDirectoryPage')
const EventDetailPage = page(() => import('./pages/EventDetail'), 'EventDetailPage')
const EventFormPage = page(() => import('./pages/EventForm'), 'EventFormPage')
const ActivityConfigurationLayout = page(() => import('./pages/ActivityConfigPage'), 'ActivityConfigurationLayout')
const ActivityConfigDetailPage = page(() => import('./pages/ActivityConfigPage'), 'ActivityConfigDetailPage')
const ActivityConfigListPage = page(() => import('./pages/ActivityConfigPage'), 'ActivityConfigListPage')
const ActivityConfigFormPage = page(() => import('./pages/ActivityConfigForm'), 'ActivityConfigFormPage')
const CommitteeConfigPage = page(() => import('./pages/CommitteeConfigPage'), 'CommitteeConfigPage')
const CommitteeDirectory = page(() => import('./pages/CommitteeDirectory'), 'CommitteeDirectory')
const CommitteeMemberDetailPage = page(() => import('./pages/CommitteeMemberPage'), 'CommitteeMemberDetailPage')
const CommitteeMemberFormPage = page(() => import('./pages/CommitteeMemberPage'), 'CommitteeMemberFormPage')
const CommitteeTransitionPage = page(() => import('./pages/CommitteeTransitionPage'), 'CommitteeTransitionPage')
const OrganizationDetailPage = page(() => import('./pages/OrganizationsPage'), 'OrganizationDetailPage')
const OrganizationFormPage = page(() => import('./pages/OrganizationsPage'), 'OrganizationFormPage')
const OrganizationListPage = page(() => import('./pages/OrganizationsPage'), 'OrganizationListPage')
const OwnOrganizationPage = page(() => import('./pages/OrganizationsPage'), 'OwnOrganizationPage')
const ZoneSettingsPage = page(() => import('./pages/OrganizationsPage'), 'ZoneSettingsPage')

const router = createBrowserRouter([{
  element: <AppShell />,
  errorElement: <RouteError />,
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
