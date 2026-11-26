import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { buildContainer } from './container.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

/**
 * Process entry point: load config → build dependencies → start HTTP server → handle shutdown.
 */
async function main() {
  const config = loadConfig();
  const container = buildContainer(config);
  const { logger, database } = container;

  try {
    await database.ping();
    logger.info('Connected to PostgreSQL');
  } catch (err) {
    // Not fatal: the API starts and /health/ready reports the problem until the DB comes back.
    logger.warn(
      { err },
      'PostgreSQL is not reachable yet — is the database running? (npm run db:up)',
    );
  }

  const app = createApp(container);
  const server = app.listen(config.server.port, () => {
    logger.info(`CLOUDEX API listening on http://localhost:${config.server.port}`);
    if (config.docs.enabled) {
      logger.info(`API docs at http://localhost:${config.server.port}/api/docs`);
    }
    container
      .startBackgroundJobs()
      .catch((err) => logger.error({ err }, 'Failed to start background jobs'));
  });

  server.on('error', (err) => {
    logger.fatal({ err }, 'HTTP server failed to start');
    process.exit(1);
  });

  // Graceful shutdown: stop accepting new connections, let in-flight requests finish,
  // close the DB pool, then exit. A timer forces exit if something hangs.
  let shuttingDown = false;
  const shutdown = (reason, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ reason }, 'Shutting down');

    setTimeout(() => {
      logger.error('Graceful shutdown timed out — forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    server.close(async (closeErr) => {
      await container
        .dispose()
        .catch((err) => logger.error({ err }, 'Error while closing resources'));
      process.exit(closeErr ? 1 : exitCode);
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled promise rejection');
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    shutdown('uncaughtException', 1);
  });
}

main().catch((err) => {
  // The logger may not exist yet (e.g. invalid config), so fall back to stderr.
  // eslint-disable-next-line no-console
  console.error(err.message ?? err);
  process.exit(1);
});
