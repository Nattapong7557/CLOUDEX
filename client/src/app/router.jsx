import { createBrowserRouter } from 'react-router';

import { FullPageSpinner } from '../shared/ui/FullPageSpinner.jsx';
import { AppLayout } from './layouts/AppLayout.jsx';
import { AuthLayout } from './layouts/AuthLayout.jsx';
import { RedirectIfAuthenticated, RequireAuth, RequireRole } from './routing/guards.jsx';

/**
 * Loads a page module only when its route is visited (code splitting). The first download stays
 * small; each page arrives as its own chunk on demand.
 *
 * @param {() => Promise<Record<string, import('react').ComponentType>>} importer
 * @param {string} exportName
 */
const lazyPage = (importer, exportName) => async () => {
  const module = await importer();
  return { Component: module[exportName] };
};

/**
 * Route tree. Guards are "layout routes": they render nothing themselves except <Outlet />, so
 * protection is declared once around a whole group of pages instead of inside every page.
 */
const pageRoutes = [
  {
    element: <RedirectIfAuthenticated />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          {
            path: '/login',
            lazy: lazyPage(() => import('../features/auth/pages/LoginPage.jsx'), 'LoginPage'),
          },
          {
            path: '/register',
            lazy: lazyPage(() => import('../features/auth/pages/RegisterPage.jsx'), 'RegisterPage'),
          },
        ],
      },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            index: true,
            lazy: lazyPage(
              () => import('../features/dashboard/pages/DashboardPage.jsx'),
              'DashboardPage',
            ),
          },
          {
            path: '/drives',
            lazy: lazyPage(() => import('../features/drives/pages/DrivesPage.jsx'), 'DrivesPage'),
          },
          {
            path: '/drives/:accountId',
            lazy: lazyPage(() => import('../features/files/pages/FolderPage.jsx'), 'FolderPage'),
          },
          {
            path: '/drives/:accountId/folders/:folderId',
            lazy: lazyPage(() => import('../features/files/pages/FolderPage.jsx'), 'FolderPage'),
          },
          {
            path: '/files',
            lazy: lazyPage(
              () => import('../features/files/pages/AllFilesPage.jsx'),
              'AllFilesPage',
            ),
          },
          {
            path: '/recent',
            lazy: lazyPage(
              () => import('../features/files/pages/RecentFilesPage.jsx'),
              'RecentFilesPage',
            ),
          },
          {
            path: '/upload',
            lazy: lazyPage(() => import('../features/files/pages/UploadPage.jsx'), 'UploadPage'),
          },
          {
            path: '/trash',
            lazy: lazyPage(() => import('../features/files/pages/TrashPage.jsx'), 'TrashPage'),
          },
          {
            path: '/settings',
            lazy: lazyPage(
              () => import('../features/settings/pages/SettingsPage.jsx'),
              'SettingsPage',
            ),
          },
          {
            path: '/sync',
            lazy: lazyPage(
              () => import('../features/sync/pages/SyncStatusPage.jsx'),
              'SyncStatusPage',
            ),
          },
          {
            // The whole admin area behind ONE role check. (The server also refuses every /admin API
            // call from non-admins — this guard only keeps the UI tidy.)
            element: <RequireRole roles={['admin']} />,
            children: [
              {
                path: '/admin',
                lazy: lazyPage(
                  () => import('../features/admin/pages/AdminOverviewPage.jsx'),
                  'AdminOverviewPage',
                ),
              },
              {
                path: '/admin/users',
                lazy: lazyPage(
                  () => import('../features/admin/pages/AdminUsersPage.jsx'),
                  'AdminUsersPage',
                ),
              },
              {
                path: '/admin/activity',
                lazy: lazyPage(
                  () => import('../features/admin/pages/AdminActivityPage.jsx'),
                  'AdminActivityPage',
                ),
              },
            ],
          },
          {
            path: '*',
            lazy: lazyPage(() => import('./pages/NotFoundPage.jsx'), 'NotFoundPage'),
          },
        ],
      },
    ],
  },
];

/** Root route: shows a spinner while the first lazy page chunk downloads. */
export const routes = [{ hydrateFallbackElement: <FullPageSpinner />, children: pageRoutes }];

export const createAppRouter = () => createBrowserRouter(routes);
