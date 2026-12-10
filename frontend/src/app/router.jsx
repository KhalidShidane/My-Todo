import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/layouts/AppLayout';
import { AuthLayout, PublicLayout } from '@/layouts/PublicLayouts';
import { RedirectIfAuthenticated, RequireAuth, RequireGuest, RequireRole } from '@/routes/guards';
import { NotFoundPage, RouteErrorBoundary } from '@/features/errors/ErrorPages';

// Every page is a lazy chunk (docs/FRONTEND-ARCHITECTURE.md §4.5); admin and chart pages stay
// out of the initial bundle.
const page = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));

const LandingPage = page(() => import('@/features/landing/LandingPage'), 'LandingPage');
const LoginPage = page(() => import('@/features/auth/AuthPages'), 'LoginPage');
const RegisterPage = page(() => import('@/features/auth/AuthPages'), 'RegisterPage');
const ForgotPasswordPage = page(() => import('@/features/auth/AuthPages'), 'ForgotPasswordPage');
const ResetPasswordPage = page(() => import('@/features/auth/AuthPages'), 'ResetPasswordPage');
const DashboardPage = page(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage');
const GoalsPage = page(() => import('@/features/goals/GoalsPage'), 'GoalsPage');
const BudgetPage = page(() => import('@/features/budget/BudgetPage'), 'BudgetPage');
const TasksPage = page(() => import('@/features/tasks/pages/TasksPage'), 'TasksPage');
const TaskDetailsPage = page(() => import('@/features/tasks/pages/TaskDetailsPage'), 'TaskDetailsPage');
const TodayPage = page(() => import('@/features/tasks/pages/SmartListPages'), 'TodayPage');
const UpcomingPage = page(() => import('@/features/tasks/pages/SmartListPages'), 'UpcomingPage');
const CompletedPage = page(() => import('@/features/tasks/pages/SmartListPages'), 'CompletedPage');
const CalendarPage = page(() => import('@/features/calendar/CalendarPage'), 'CalendarPage');
const ProjectsPage = page(() => import('@/features/projects/ProjectsPage'), 'ProjectsPage');
const AnalyticsPage = page(() => import('@/features/analytics/AnalyticsPage'), 'AnalyticsPage');
const ProfilePage = page(() => import('@/features/profile/ProfilePage'), 'ProfilePage');
const SettingsPage = page(() => import('@/features/settings/SettingsPage'), 'SettingsPage');
const StudyPlannerPage = page(() => import('@/features/studyPlanner/StudyPlannerPage'), 'StudyPlannerPage');
const CreateStudyPlanPage = page(() => import('@/features/studyPlanner/CreateStudyPlanPage'), 'CreateStudyPlanPage');
const StudyPlanDetailPage = page(() => import('@/features/studyPlanner/StudyPlanDetailPage'), 'StudyPlanDetailPage');
const NotificationsPage = page(() => import('@/features/notifications/NotificationsPage'), 'NotificationsPage');
const AdminDashboardPage = page(() => import('@/features/admin/AdminPages'), 'AdminDashboardPage');
const AdminUsersPage = page(() => import('@/features/admin/AdminPages'), 'AdminUsersPage');
const AdminTenantsPage = page(() => import('@/features/admin/AdminPages'), 'AdminTenantsPage');
const AdminSettingsPage = page(() => import('@/features/admin/AdminPages'), 'AdminSettingsPage');
const AdminActivityPage = page(() => import('@/features/admin/AdminPages'), 'AdminActivityPage');
const AdminAiPage = page(() => import('@/features/admin/AdminAiPage'), 'AdminAiPage');

export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        element: <RedirectIfAuthenticated />,
        children: [{ element: <PublicLayout />, children: [{ path: '/', element: <LandingPage /> }] }],
      },
      {
        element: <AuthLayout />,
        children: [
          {
            element: <RequireGuest />,
            children: [
              { path: '/login', element: <LoginPage /> },
              { path: '/register', element: <RegisterPage /> },
              { path: '/forgot-password', element: <ForgotPasswordPage /> },
            ],
          },
          { path: '/reset-password', element: <ResetPasswordPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { path: '/dashboard', element: <DashboardPage /> },
              { path: '/goals', element: <GoalsPage /> },
              { path: '/budget', element: <BudgetPage /> },
              { path: '/tasks', element: <TasksPage /> },
              { path: '/tasks/:id', element: <TaskDetailsPage /> },
              { path: '/today', element: <TodayPage /> },
              { path: '/upcoming', element: <UpcomingPage /> },
              { path: '/completed', element: <CompletedPage /> },
              { path: '/calendar', element: <CalendarPage /> },
              { path: '/projects', element: <ProjectsPage /> },
              { path: '/projects/:id', element: <Navigate to="/projects" replace /> },
              { path: '/analytics', element: <AnalyticsPage /> },
              { path: '/profile', element: <ProfilePage /> },
              { path: '/settings', element: <SettingsPage /> },
              { path: '/notifications', element: <NotificationsPage /> },
              { path: '/study-planner', element: <StudyPlannerPage /> },
              { path: '/study-planner/new', element: <CreateStudyPlanPage /> },
              { path: '/study-planner/:id', element: <StudyPlanDetailPage /> },
              {
                element: <RequireRole role="super_admin" />,
                children: [
                  { path: '/admin', element: <AdminDashboardPage /> },
                  { path: '/admin/users', element: <AdminUsersPage /> },
                  { path: '/admin/tenants', element: <AdminTenantsPage /> },
                  { path: '/admin/settings', element: <AdminSettingsPage /> },
                  { path: '/admin/activity', element: <AdminActivityPage /> },
                  { path: '/admin/ai', element: <AdminAiPage /> },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage standalone /> },
    ],
  },
]);
