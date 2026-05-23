import Fastify, { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import dotenv from 'dotenv';

import { db } from './db.js';

// Routes
import authRoutes from './routes/auth.js';
import racesRoutes from './routes/races.js';
import plansRoutes from './routes/plans.js';
import workoutsRoutes from './routes/workouts.js';
import stravaRoutes from './routes/strava.js';

dotenv.config();

const parseCorsOrigin = () => {
  const raw = process.env.CORS_ORIGIN?.trim();

  if (!raw || raw === '*') {
    return true;
  }

  if (raw.includes(',')) {
    return raw
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  return raw;
};

export async function build(): Promise<FastifyInstance> {
  const isDev = process.env.NODE_ENV !== 'production';

  const app = Fastify({
    logger: isDev
      ? {
          level: process.env.LOG_LEVEL || 'info',
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              ignore: 'pid,hostname',
              translateTime: 'SYS:standard',
            },
          },
        }
      : {
          level: process.env.LOG_LEVEL || 'info',
        },
  });

  // --- Plugins ---
  await app.register(cors, {
    origin: parseCorsOrigin(),
    credentials: true,
  });

  await app.register(cookie, {
    secret: process.env.COOKIE_SECRET || process.env.JWT_SECRET,
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET!,
    cookie: {
      cookieName: 'token',
      signed: false,
    },
  });

  // --- Decorators ---
  app.decorate(
  'authenticate',
  async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify({ onlyCookie: true });
    } catch (err) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
  }
);

  // --- Health Check ---
  app.get('/health', async (_req, reply) => {
    try {
      await db.selectFrom('users').select('id').limit(1).execute();
      return { status: 'ok' };
    } catch (err) {
      reply.code(500);
      return { status: 'error', message: 'DB connection failed' };
    }
  });

  // --- Routes ---
 
  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(racesRoutes, { prefix: '/races' });
  await app.register(plansRoutes, { prefix: '/plans' });
  await app.register(workoutsRoutes, { prefix: '/workouts' });
  await app.register(stravaRoutes, { prefix: '/strava' });

  // --- Global Error Handler ---
  app.setErrorHandler((error, _req, reply) => {
    app.log.error({ err: error }, 'request failed');
    const message = error instanceof Error ? error.message : 'Internal Server Error';

    // Fastify validation errors
    if ((error as any).validation) {
      return reply.status(400).send({
        error: 'Validation Error',
        details: (error as any).validation,
      });
    }

    // Custom statusCode errors
    if ((error as any).statusCode) {
      return reply.status((error as any).statusCode).send({
        error: message,
      });
    }

    // Fallback
    return reply.status(500).send({
      error: 'Internal Server Error',
    });
  });

  return app;
}

// --- Start Server ---
async function start() {
  const app = await build();

  const port = Number(process.env.PORT) || 3000;

  try {
    await app.listen({ port, host: '127.0.0.1' });
    app.log.info(`Server running on port ${port}`);
  } catch (err) {
    app.log.error({ err }, 'failed to start server');
    process.exit(1);
  }
}

// Only run if not imported (important for tests)
if (process.env.NODE_ENV !== 'test') {
  start();
}