/**
 * Sidebar structure in one place (data, not markup). The Sidebar component just renders it,
 * so adding a page = adding one entry here + one route in router.jsx.
 *
 * @typedef {{ to: string, label: string, icon: string, end?: boolean }} NavItem
 * @typedef {{ id: string, label?: string, items: NavItem[] }} NavSection
 */

/** @type {NavSection[]} */
export const customerNavigation = [
  {
    id: 'main',
    items: [
      { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
      { to: '/files', label: 'All Files', icon: 'file' },
      { to: '/drives', label: 'My Drives', icon: 'drive' },
      { to: '/upload', label: 'Upload Files', icon: 'upload' },
      { to: '/recent', label: 'Recent Files', icon: 'clock' },
      { to: '/trash', label: 'Trash', icon: 'trash' },
      { to: '/sync', label: 'Sync Status', icon: 'activity' },
    ],
  },
  {
    id: 'system',
    label: 'ระบบ',
    items: [{ to: '/settings', label: 'Settings', icon: 'settings' }],
  },
];

/**
 * Extra section for admins. Admins keep the customer menu too — they may link their own Drives —
 * but only they get this one (and the server refuses /admin APIs to anyone else anyway).
 * @type {NavSection}
 */
export const adminSection = {
  id: 'admin',
  label: 'ผู้ดูแลระบบ',
  items: [
    { to: '/admin', label: 'Overview', icon: 'dashboard', end: true },
    { to: '/admin/users', label: 'Users', icon: 'settings' },
    { to: '/admin/activity', label: 'Activity Logs', icon: 'activity' },
  ],
};

/** @param {'customer'|'admin'} role */
export const navigationFor = (role) =>
  role === 'admin' ? [...customerNavigation, adminSection] : customerNavigation;
