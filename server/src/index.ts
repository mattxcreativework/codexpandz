import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { cleanupExpiredRecords, createDatabase } from './db/database.js';
import { logger } from './lib/logger.js';
import { ConsoleMailer } from './lib/mailer.js';
import { enforceSingleSuperAdmin, promoteSuperAdmin } from './modules/users/service.js';

function loadDotEnv(): void {
  // src/ and dist/ both live one level below the workspace root.
  const envPath = fileURLToPath(new URL('../../.env', import.meta.url));

  try {
    process.loadEnvFile(envPath);
  } catch {
    logger.warn('Arquivo .env não encontrado; usando variáveis do ambiente.');
  }
}

function main(): void {
  loadDotEnv();

  const config = loadConfig();

  if (config.isProduction) {
    logger.error(
      'Envio de e-mail real ainda não está configurado neste passo. ' +
        'O servidor não inicia em produção para evitar códigos de acesso expostos em logs.'
    );
    process.exitCode = 1;
    return;
  }

  const databasePath =
    config.databasePath === ':memory:'
      ? config.databasePath
      : resolve(process.cwd(), config.databasePath);

  const db = createDatabase(databasePath);
  cleanupExpiredRecords(db);

  const demoted = enforceSingleSuperAdmin(db, config.superAdminEmail);
  if (demoted > 0) {
    logger.warn('Contas que não são o proprietário foram rebaixadas de SUPER_ADMIN.', {
      affected: demoted
    });
  }

  const owner = promoteSuperAdmin(db, config.superAdminEmail);
  if (owner) {
    logger.info('Conta proprietária reconhecida como SUPER_ADMIN.', { userId: owner.id });
  }

  const app = createApp({
    config,
    db,
    mailer: new ConsoleMailer()
  });

  const server = app.listen(config.port, () => {
    logger.info('CodeXpandz API iniciada', {
      url: `http://localhost:${config.port}`,
      environment: config.nodeEnv
    });
  });

  const shutdown = (signal: string): void => {
    logger.info('Encerrando servidor', { signal });
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
