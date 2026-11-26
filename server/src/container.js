import { BackgroundTasks } from './core/backgroundTasks.js';
import { createLogger } from './core/logger.js';
import { createPool, Database } from './db/database.js';
import { createRetentionCleanup } from './db/maintenance.js';
import { GoogleDriveApi } from './integrations/google/googleDriveApi.js';
import { GoogleOAuthClient } from './integrations/google/googleOAuthClient.js';
import { PeriodicJob } from './jobs/periodicJob.js';
import { createAuthenticate } from './middlewares/authenticate.js';
import { createAdminModule } from './modules/admin/index.js';
import { ActivityLogRepository } from './modules/activity/activityLog.repository.js';
import { ActivityLogger } from './modules/activity/activityLogger.js';
import { createAuthModule } from './modules/auth/index.js';
import { FilesRepository } from './modules/files/files.repository.js';
import { createFilesModule } from './modules/files/index.js';
import { createGoogleAccountsModule } from './modules/google-accounts/index.js';
import { createHealthModule } from './modules/health/index.js';
import { createMeModule } from './modules/me/index.js';
import { createNotificationHooks } from './modules/notifications/notificationHooks.js';
import { createNotificationsModule } from './modules/notifications/index.js';
import { SettingsRepository } from './modules/settings/settings.repository.js';
import { createSyncModule } from './modules/sync/index.js';
import { SyncTrigger } from './modules/sync/syncRuns.repository.js';
import { UsersRepository } from './modules/users/users.repository.js';
import { BcryptPasswordHasher } from './security/passwordHasher.js';
import { JwtService } from './security/jwtService.js';
import { TokenCipher } from './security/tokenCipher.js';

const MAINTENANCE_INTERVAL_SECONDS = 6 * 60 * 60;

/**
 * Composition Root — the ONE place where the application is assembled.
 *
 * Shared infrastructure (logger, database, security services, external-service adapters,
 * `authenticate`) is created here once. Each feature module's `create…Module()` factory wires its
 * own internal classes from these shared pieces. No class does `new SomethingConcrete()` for a
 * dependency it uses — it receives it through its constructor (Dependency Injection). Benefits:
 *  - Tests can pass fakes (see `overrides`) — e.g. a fake Google, so tests never call the internet.
 *  - Swapping an implementation touches only the place it is created.
 *  - Adding a module = one line in `modules` below.
 *
 * @param {import('./config/env.js').AppConfig} config
 * @param {Partial<{
 *   logger: import('pino').Logger,
 *   database: Database,
 *   googleOAuthClient: GoogleOAuthClient,
 *   googleDriveApi: GoogleDriveApi,
 * }>} [overrides]
 */
export function buildContainer(config, overrides = {}) {
  const logger = overrides.logger ?? createLogger(config.log);
  const database = overrides.database ?? new Database(createPool(config.database, logger));

  // Shared security services
  const passwordHasher = new BcryptPasswordHasher({ cost: config.auth.bcryptCost });
  const jwtService = new JwtService({
    secret: config.auth.accessTokenSecret,
    accessTokenTtlSeconds: config.auth.accessTokenTtlSeconds,
  });
  const tokenCipher = new TokenCipher({ key: config.encryption.tokenKey });

  // External service adapters
  const googleOAuthClient = overrides.googleOAuthClient ?? new GoogleOAuthClient(config.google);
  const googleDriveApi = overrides.googleDriveApi ?? new GoogleDriveApi();

  // Shared repositories, middleware and runtime services
  const usersRepository = new UsersRepository({ database });
  const filesRepository = new FilesRepository({ database });
  const authenticate = createAuthenticate({ jwtService, usersRepository });
  const backgroundTasks = new BackgroundTasks({ logger });
  const settingsRepository = new SettingsRepository({ database });
  const activityLogger = new ActivityLogger({
    activityLogRepository: new ActivityLogRepository({ database }),
    backgroundTasks,
  });
  const notifications = createNotificationsModule({
    database,
    settingsRepository,
    logger,
    authenticate,
  });
  // Turns domain events (sync failed, quota nearly full…) into notifications. The modules that
  // raise these events know nothing about notifications — they only call the hooks they were given.
  const notify = createNotificationHooks(notifications.notificationsService);

  // google-accounts ⇄ sync: sync needs the accounts module, and a newly linked account should be
  // synced right away. The hook is a closure that reads `sync` only when it is CALLED (after the
  // container is fully built), so neither module imports the other's service — the composition
  // root is the only place that knows about both.
  const googleAccounts = createGoogleAccountsModule({
    config,
    database,
    logger,
    tokenCipher,
    googleOAuthClient,
    googleDriveApi,
    authenticate,
    activityLogger,
    onAccountConnected: async (account) => {
      await sync.syncService.requestSync(account.userId, {
        accountId: account.id,
        trigger: SyncTrigger.INITIAL,
      });
    },
    onReauthRequired: notify.reauthRequired,
  });
  const sync = createSyncModule({
    config,
    database,
    logger,
    googleAccountsRepository: googleAccounts.googleAccountsRepository,
    googleAccountAuth: googleAccounts.googleAccountAuth,
    googleDriveApi,
    filesRepository,
    backgroundTasks,
    authenticate,
    events: { onSyncFailed: notify.syncFailed, onQuotaRefreshed: notify.quotaRefreshed },
  });
  // Background jobs. Each is just "a task + an interval" — the timer mechanics live in PeriodicJob.
  // Safe with several server processes: SyncService takes a per-account database lock.
  const syncScheduler = new PeriodicJob({
    name: 'sync-scheduler',
    intervalSeconds: config.sync.schedulerIntervalSeconds,
    logger,
    task: async () => {
      const count = await sync.syncService.syncDueAccounts();
      if (count > 0) logger.info({ accounts: count }, 'Scheduled sync completed');
    },
  });
  const retentionJob = new PeriodicJob({
    name: 'retention-cleanup',
    intervalSeconds: MAINTENANCE_INTERVAL_SECONDS,
    logger,
    task: createRetentionCleanup({ database, logger }),
  });

  const files = createFilesModule({
    config,
    database,
    filesRepository,
    googleAccountsRepository: googleAccounts.googleAccountsRepository,
    googleAccountAuth: googleAccounts.googleAccountAuth,
    googleDriveApi,
    // Trashing/restoring/deleting a folder also affects everything inside it at Google;
    // a background sync brings those children up to date in CLOUDEX.
    onFolderContentsChanged: async (account) => {
      await sync.syncService.requestSync(account.userId, {
        accountId: account.id,
        trigger: SyncTrigger.MANUAL,
      });
    },
    uploadEvents: {
      onUploadSucceeded: notify.uploadSucceeded,
      onUploadFailed: notify.uploadFailed,
    },
    activityLogger,
    authenticate,
  });

  const modules = [
    createHealthModule({ database }),
    createAuthModule({
      config,
      database,
      usersRepository,
      passwordHasher,
      jwtService,
      authenticate,
      activityLogger,
    }),
    createMeModule({ settingsRepository, usersRepository, activityLogger, authenticate }).module,
    googleAccounts.module,
    sync.module,
    files.module,
    files.dashboardModule,
    notifications.module,
    createAdminModule({
      database,
      logger,
      googleAccountsRepository: googleAccounts.googleAccountsRepository,
      googleAccountAuth: googleAccounts.googleAccountAuth,
      googleOAuthClient,
      activityLogger,
      authenticate,
    }).module,
  ];

  return {
    config,
    logger,
    database,
    modules,
    backgroundTasks,
    syncService: sync.syncService,

    /** Work that runs once the HTTP server is up (not in tests, which drive the app directly). */
    async startBackgroundJobs() {
      const interrupted = await sync.syncRunsRepository.failInterrupted();
      if (interrupted > 0)
        logger.warn({ interrupted }, 'Closed sync runs left over from a restart');
      if (config.sync.schedulerEnabled) syncScheduler.start();
      if (config.maintenance.enabled) retentionJob.start({ runNow: true });
    },

    /** Stops jobs, lets in-flight work finish, then closes the database. Order matters. */
    async dispose() {
      await Promise.all([syncScheduler.stop(), retentionJob.stop()]);
      await backgroundTasks.drain();
      await database.close();
    },
  };
}
