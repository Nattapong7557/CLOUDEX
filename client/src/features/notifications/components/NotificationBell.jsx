import { useId, useRef } from 'react';
import { useNavigate } from 'react-router';

import { formatRelativeTime } from '../../../shared/lib/format.js';
import { Icon } from '../../../shared/ui/Icon.jsx';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '../hooks/useNotifications.js';
import styles from './NotificationBell.module.css';

/** Navbar bell with an unread badge and a panel of the latest notifications (Popover API). */
export function NotificationBell() {
  const panelId = useId();
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const navigate = useNavigate();
  const { data } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const unread = data?.unreadCount ?? 0;

  const placePanel = (event) => {
    if (event.newState !== 'open') return;
    const rect = buttonRef.current.getBoundingClientRect();
    panelRef.current.style.top = `${rect.bottom + 8}px`;
    panelRef.current.style.left = `${Math.max(8, rect.right - panelRef.current.offsetWidth)}px`;
  };

  const open = (notification) => {
    if (!notification.read) markRead.mutate(notification.id);
    panelRef.current.hidePopover?.();
    if (notification.link) navigate(notification.link);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={styles.bell}
        popoverTarget={panelId}
        aria-label={unread > 0 ? `การแจ้งเตือน (ยังไม่อ่าน ${unread})` : 'การแจ้งเตือน'}
      >
        <Icon name="bell" />
        {unread > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      <div
        ref={panelRef}
        id={panelId}
        popover="auto"
        className={styles.panel}
        onToggle={placePanel}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>การแจ้งเตือน</h2>
          {unread > 0 && (
            <button type="button" className={styles.markAll} onClick={() => markAllRead.mutate()}>
              อ่านทั้งหมด
            </button>
          )}
        </div>

        {data?.items.length === 0 && <p className={styles.empty}>ยังไม่มีการแจ้งเตือน</p>}
        <ul className={styles.list}>
          {data?.items.map((notification) => (
            <li key={notification.id}>
              <button
                type="button"
                className={`${styles.item} ${notification.read ? '' : styles.unread}`}
                onClick={() => open(notification)}
              >
                <span className={styles.itemTitle}>{notification.title}</span>
                <span className={styles.itemBody}>{notification.body}</span>
                <span className={styles.itemTime}>
                  {formatRelativeTime(notification.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
