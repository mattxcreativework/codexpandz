import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express, {
  Router,
  type Express,
  type NextFunction,
  type Request,
  type Response
} from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { adminAiRouter } from './ai/admin-routes.js';
import { createAiEngine, type AiEngine } from './ai/engine.js';
import { projectFilesRouter } from './ai/files-routes.js';
import { aiRouter } from './ai/routes.js';
import type { AppConfig } from './config/env.js';
import type { Database } from './db/database.js';
import type { Mailer } from './lib/mailer.js';
import { logger } from './lib/logger.js';
import { adminRouter } from './modules/admin/routes.js';
import { authRouter } from './modules/auth/routes.js';
import { projectsRouter } from './modules/projects/routes.js';
import { usersRouter } from './modules/users/routes.js';
import { errorHandler } from './middleware/error-handler.js';
import { originCheck } from './middleware/origin.js';
import { createRateLimiters } from './middleware/rate-limit.js';
import { requestId } from './middleware/request-id.js';

export interface AppDependencies {
  config: AppConfig;
  db: Database;
  mailer: Mailer;
  ai?: AiEngine;
}

export function createApp({ config, db, mailer, ai: providedAi }: AppDependencies): Express {
  const app = express();
  const limiters = createRateLimiters(db, config);
  const ai = providedAi ?? createAiEngine({ db, config });

  const clientDist = config.clientDistPath
    ? resolve(config.clientDistPath)
    : resolve(import.meta.dirname, '../../client/dist');
  const hasClientBuild = existsSync(resolve(clientDist, 'index.html'));

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ? 1 : false);

  app.use(requestId);
  app.use(
    helmet({
      contentSecurityPolicy:
        config.isProduction && hasClientBuild
          ? {
              directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", 'data:'],
                fontSrc: ["'self'", 'data:'],
                connectSrc: ["'self'"],
                objectSrc: ["'none'"],
                baseUri: ["'self'"],
                formAction: ["'self'"],
                frameAncestors: ["'none'"]
              }
            }
          : false,
      hsts: config.isProduction,
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'no-referrer' }
    })
  );
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  app.use(limiters.global);
  app.use(originCheck(config.appOrigin));

  const api = Router();

  api.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'codexpandz-api',
      version: '0.1.0',
      timestamp: new Date().toISOString()
    });
  });

  api.use('/auth', authRouter({ db, config, mailer, limiters }));
  api.use('/users', usersRouter(db));
  api.use('/ai', aiRouter({ db, config, ai, limiters }));
  api.use('/projects/:projectId/files', projectFilesRouter(db));
  api.use('/admin/ai', adminAiRouter(db, config, ai));
  api.use('/admin', adminRouter(db));
  api.use('/projects', projectsRouter(db));

  api.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' }
    });
  });

  app.use('/api', api);

  if (hasClientBuild) {
    app.use(
      express.static(clientDist, {
        index: false,
        maxAge: config.isProduction ? '1h' : 0
      })
    );

    app.use((req: Request, res: Response, next: NextFunction) => {
      if ((req.method === 'GET' || req.method === 'HEAD') && !req.path.startsWith('/api')) {
        res.sendFile(resolve(clientDist, 'index.html'));
        return;
      }
      next();
    });
  }

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' }
    });
  });

  app.use(errorHandler);

  logger.info('Aplicação Express configurada', {
    clientBuild: hasClientBuild,
    environment: config.nodeEnv
  });

  return app;
}
