import { NotFoundError } from '../../core/errors.js';
import { NotificationType } from '../settings/settings.repository.js';

const HOUR_MS = 60 * 60 * 1000;

/**
 * In-app notifications.
 *
 * Notifying is a SIDE EFFECT of other work (a sync, an upload…). It must never make that work
 * fail, so `notify` swallows and logs its own errors instead of throwing.
 */
export class NotificationsService {
  #repository;
  #settingsRepository;
  #logger;
  #now;

  /**
   * @param {object} deps
   * @param {import('./notifications.repository.js').NotificationsRepository} deps.notificationsRepository
   * @param {import('../settings/settings.repository.js').SettingsRepository} deps.settingsRepository
   * @param {import('pino').Logger} deps.logger
   * @param {() => Date} [deps.now]
   */
  constructor({ notificationsRepository, settingsRepository, logger, now = () => new Date() }) {
    this.#repository = notificationsRepository;
    this.#settingsRepository = settingsRepository;
    this.#logger = logger;
    this.#now = now;
  }

  /**
   * @param {string} userId
   * @param {string} type  one of NotificationType
   * @param {{ title: string, body: string, data?: object, subjectId?: string, quietHours?: number }} message
   *   `subjectId` + `quietHours`: skip if the same type about the same subject was sent within the window.
   */
  async notify(userId, type, { title, body, data = {}, subjectId, quietHours }) {
    try {
      const { notificationPrefs } = await this.#settingsRepository.get(userId);
      if (notificationPrefs[type] === false) return;

      if (subjectId && quietHours) {
        const since = new Date(this.#now().getTime() - quietHours * HOUR_MS);
        if (await this.#repository.existsSince({ userId, type, subjectId, since })) return;
      }

      await this.#repository.create({
        userId,
        type,
        title,
        body,
        data: subjectId ? { ...data, subjectId } : data,
      });
    } catch (err) {
      this.#logger.error({ err, type }, 'Failed to create notification');
    }
  }

  async listForUser(userId, limit = 20) {
    const [items, unreadCount] = await Promise.all([
      this.#repository.listForUser(userId, limit),
      this.#repository.countUnread(userId),
    ]);
    return { items, unreadCount };
  }

  async markRead(userId, notificationId) {
    if (!(await this.#repository.markRead(notificationId, userId))) {
      throw new NotFoundError('Notification not found');
    }
  }

  markAllRead(userId) {
    return this.#repository.markAllRead(userId);
  }
}

/**
 * The wording of every notification, in one place. Stored at creation time so the history keeps
 * reading the same even if wording changes later.
 */
export const NotificationMessages = {
  syncFailed: (account) => ({
    type: NotificationType.SYNC_FAILED,
    title: 'ซิงค์ไม่สำเร็จ',
    body: `ดึงข้อมูลจาก ${account.email} ไม่สำเร็จ ระบบจะลองใหม่อัตโนมัติ`,
    data: { accountId: account.id, link: '/sync' },
    subjectId: account.id,
    quietHours: 6, // a flaky account must not flood the bell
  }),
  reauthRequired: (account) => ({
    type: NotificationType.REAUTH_REQUIRED,
    title: 'ต้องเชื่อมบัญชี Google ใหม่',
    body: `สิทธิ์เข้าถึง ${account.email} หมดอายุหรือถูกยกเลิก กรุณาเชื่อมต่อใหม่ที่ My Drives`,
    data: { accountId: account.id, link: '/drives' },
  }),
  storageAlmostFull: (account, percent) => ({
    type: NotificationType.STORAGE_ALMOST_FULL,
    title: 'พื้นที่ Google Drive ใกล้เต็ม',
    body: `${account.email} ใช้พื้นที่ไปแล้ว ${percent}%`,
    data: { accountId: account.id, link: '/drives' },
    subjectId: account.id,
    quietHours: 24,
  }),
  uploadSucceeded: (fileName, accountEmail) => ({
    type: NotificationType.UPLOAD_SUCCEEDED,
    title: 'อัปโหลดสำเร็จ',
    body: `${fileName} → ${accountEmail}`,
    data: { link: '/recent' },
  }),
  uploadFailed: (fileName) => ({
    type: NotificationType.UPLOAD_FAILED,
    title: 'อัปโหลดไม่สำเร็จ',
    body: `อัปโหลด ${fileName} ไม่สำเร็จ`,
    data: { link: '/upload' },
  }),
};
