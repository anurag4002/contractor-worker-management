import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import requestLogger from './common/logger/morgan.js';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

import routes from './routes/index.js';
import notFoundMiddleware from './middlewares/notFound.middleware.js';
import errorMiddleware from './middlewares/error.middleware.js';
import ensureDatabaseConnection from './middlewares/database.middleware.js';
import connectDatabase from './database/mongodb.js';
import mongoose from 'mongoose';
import env from './config/env.js';

const app = express();

app.set('trust proxy', 1);

/*
|
|--------------------------------------------------------------------------
| Security Middleware
|--------------------------------------------------------------------------
|
*/

app.use(helmet());

const allowedOrigins = [
  env.CLIENT_URL,
  'https://contractor-worker-management.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5000',
].filter(Boolean);

const normalizeOrigin = (origin) => {
  if (!origin) return '';
  try {
    const url = new URL(origin);
    return `${url.protocol}//${url.host}`;
  } catch {
    return origin.trim().replace(/\/+$/, '');
  }
};

const isOriginAllowed = (origin) => {
  const normalizedOrigin = normalizeOrigin(origin);
  return allowedOrigins.some((allowed) => normalizeOrigin(allowed) === normalizedOrigin);
};

app.use(
  cors({
    origin: (origin, callback) => {
      const allowed = !origin || isOriginAllowed(origin);
      if (allowed) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    allowedHeaders: [
      'Accept',
      'Accept-Language',
      'Content-Language',
      'Content-Type',
      'Authorization',
    ],
  })
);

/*
|--------------------------------------------------------------------------
| Rate Limiter
|--------------------------------------------------------------------------
*/

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator,
});

app.use(limiter);

/*
|--------------------------------------------------------------------------
| Request Parsers
|--------------------------------------------------------------------------
*/

app.use(express.json());

app.use(
  express.urlencoded({
    extended: true,
  })
);

/*
|--------------------------------------------------------------------------
| Compression
|--------------------------------------------------------------------------
*/

app.use(compression());

/*
|--------------------------------------------------------------------------
| HTTP Logger
|--------------------------------------------------------------------------
*/

app.use(requestLogger);

/*
|--------------------------------------------------------------------------
| Liveness & Readiness Endpoints
|--------------------------------------------------------------------------
*/

const READINESS_TIMEOUT_MS = 5000;
const READINESS_PING_MAX_TIME_MS = 3000;
let activeReadinessOp = null;

export const resetReadinessStateForTests = () => {
  activeReadinessOp = null;
};

app.get('/api/v1/health', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    success: true,
    message: 'Contractor Worker Management API is running.',
    timestamp: new Date().toISOString(),
  });
});

const getOrCreateReadinessOp = () => {
  if (!activeReadinessOp) {
    const op = (async () => {
      if (mongoose.connection.readyState !== 1) {
        await connectDatabase({
          maxRetries: 0,
          serverSelectionTimeoutMS: 4000,
        });
      }

      if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
        throw new Error('Database not ready');
      }

      await mongoose.connection.db.admin().ping({
        maxTimeMS: READINESS_PING_MAX_TIME_MS,
      });
    })().finally(() => {
      if (activeReadinessOp === op) {
        activeReadinessOp = null;
      }
    });

    // Prevent unhandled rejection if caller timeout wins before operation settles.
    op.catch(() => {});
    activeReadinessOp = op;
  }

  return activeReadinessOp;
};

const runBoundedReadinessCheck = async () => {
  let timeoutId;
  const opPromise = getOrCreateReadinessOp();

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('Readiness check timed out'));
    }, READINESS_TIMEOUT_MS);
  });

  try {
    await Promise.race([opPromise, timeoutPromise]);
  } finally {
    clearTimeout(timeoutId);
  }
};

app.get('/api/v1/ready', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  try {
    await runBoundedReadinessCheck();

    return res.status(200).json({
      success: true,
      status: 'ready',
      timestamp: new Date().toISOString(),
    });
  } catch {
    return res.status(503).json({
      success: false,
      status: 'unavailable',
      message: 'Database connectivity is currently unavailable.',
      timestamp: new Date().toISOString(),
    });
  }
});

/*
|--------------------------------------------------------------------------
| API Routes
|--------------------------------------------------------------------------
*/

app.use('/api/v1', ensureDatabaseConnection, routes);

/*
|--------------------------------------------------------------------------
| 404 Middleware
|--------------------------------------------------------------------------
*/

app.use(notFoundMiddleware);

/*
|--------------------------------------------------------------------------
| Global Error Handler
|--------------------------------------------------------------------------
*/

app.use(errorMiddleware);

export default app;
