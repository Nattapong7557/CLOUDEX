import { usagePercent } from './usage.js';
import { NotificationMessages } from './notifications.service.js';

/** "Almost full" means at least this share of a PERSONAL plan is used. */
export const STORAGE_WARNING_PERCENT = 90;

/**
 * Adapters from domain events to notifications. Each hook receives the event's data and decides
 * whether — and what — to tell the user. The modules raising the events stay unaware of
 * notifications entirely (Observer pattern), so either side can change independently.
 *
 * @param {import('./notifications.service.js').NotificationsService} notifications
 */
export function createNotificationHooks(notifications) {
  const send = (userId, message) => {
    const { type, ...content } = message;
    return notifications.notify(userId, type, content);
  };

  return {
    syncFailed: (account) => send(account.userId, NotificationMessages.syncFailed(account)),

    reauthRequired: (account) => send(account.userId, NotificationMessages.reauthRequired(account)),

    /** Only personal plans: an organization's shared pool is not the user's to manage. */
    quotaRefreshed: async (account, quota) => {
      if (quota.scope !== 'personal') return;
      const percent = usagePercent(quota.usedBytes, quota.limitBytes);
      if (percent === null || percent < STORAGE_WARNING_PERCENT) return;
      await send(account.userId, NotificationMessages.storageAlmostFull(account, percent));
    },

    uploadSucceeded: (userId, file) =>
      send(userId, NotificationMessages.uploadSucceeded(file.name, file.accountEmail)),

    uploadFailed: (userId, fileName) => send(userId, NotificationMessages.uploadFailed(fileName)),
  };
}
