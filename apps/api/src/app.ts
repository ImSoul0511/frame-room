import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import Fastify from 'fastify';

import type { ApiEnv } from './config/env.js';
import { createAuthenticator, type Authenticate } from './lib/auth.js';
import { registerErrorHandling } from './plugins/error-handler.js';
import { OpenApiRegistry } from './plugins/openapi.js';
import type { ApiDependencies, ApiModule } from './plugins/route.js';
import { PgDatabase, type Database } from './repositories/database.js';
import { assistantModule } from './routes/assistant.js';
import { catalogModule } from './routes/catalog.js';
import { businessModule } from './routes/business.js';
import { profileModule } from './routes/profile.js';
import { systemModule } from './routes/system.js';
import { projectsModule } from './routes/projects.js';
import { uploadsModule } from './routes/uploads.js';
import { defaultUploadInputLimit, MediaService } from './services/media.js';
import { runGalleryGrouping } from './services/gallery-groups.js';
import { runBookingSchedule } from './services/maintenance.js';

export interface BuildAppOptions {
  /** Replace the Postgres adapter, mainly in tests. */
  db?: Database;
  /** Replace Supabase token verification, mainly in tests. */
  authenticate?: Authenticate;
  /** Extra modules registered after the built-in system and profile modules. */
  modules?: ApiModule[];
  backgroundGalleryGrouping?: boolean;
  backgroundBookingSchedule?: boolean;
}

export function buildApp(env: ApiEnv, options: BuildAppOptions = {}) {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          'password',
          'token',
          'access_token',
          'refresh_token',
          'service_role',
        ],
        censor: '[REDACTED]',
      },
    },
  });
  registerErrorHandling(app);
  void app.register(multipart, {
    limits: { fileSize: defaultUploadInputLimit, files: 1, fields: 0, parts: 1 },
  });
  void app.register(cors, {
    origin: (origin, callback) => {
      const allowedOrigins = [env.WEB_ORIGIN, 'http://tauri.localhost', 'tauri://localhost'];
      const allow = !origin || allowedOrigins.includes(origin);
      callback(null, allow);
    },
  });

  const db = options.db ?? new PgDatabase(env.DATABASE_URL);
  const grouping = new AbortController();
  const schedule = new AbortController();
  let groupingTask: Promise<void> | undefined;
  let scheduleTask: Promise<void> | undefined;
  if (options.backgroundBookingSchedule && db.isConfigured) {
    app.addHook('onReady', async () => {
      scheduleTask = runBookingSchedule(db, schedule.signal, (message) => app.log.warn(message));
    });
  }
  if (options.backgroundGalleryGrouping && db.isConfigured && env.SUPABASE_SERVICE_ROLE_KEY) {
    app.addHook('onReady', async () => {
      groupingTask = runGalleryGrouping(db, new MediaService(env), grouping.signal, (message) =>
        app.log.warn(message),
      );
    });
  }
  const dependencies: ApiDependencies = {
    env,
    db,
    authenticate: options.authenticate ?? createAuthenticator(env),
    openApi: new OpenApiRegistry(),
  };
  for (const module of [
    systemModule,
    assistantModule,
    profileModule,
    catalogModule,
    projectsModule,
    uploadsModule,
    businessModule,
    ...(options.modules ?? []),
  ]) {
    module.register(app, dependencies);
  }
  // Only close a pool this function created.
  app.addHook('onClose', async () => {
    grouping.abort();
    schedule.abort();
    await Promise.all([groupingTask, scheduleTask]);
    if (!options.db) await db.close();
  });
  return app;
}
