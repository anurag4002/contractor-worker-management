import mongoose from 'mongoose';

import env from '../config/env.js';
import logger from '../common/logger/logger.js';

const DEFAULT_MAX_RETRIES = 5;
const DEFAULT_RETRY_DELAY = 5000;
const SERVERLESS_MAX_RETRIES = 1;
const SERVERLESS_RETRY_DELAY = 500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let connectionPromise = null;
let connectionEpoch = 0;
let listenersRegistered = false;
let isConnecting = false;
let activeConnectMaxRetries = null;

const isServerlessRuntime = () => process.env.VERCEL === '1';

export const registerConnectionListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('error', (error) => {
    logger.error(`MongoDB Error: ${error.message}`);
    if (!isConnecting) {
      connectionPromise = null;
    }
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB Disconnected');
    if (!isConnecting) {
      connectionPromise = null;
    }
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB Reconnected');
  });
};

const connectWithRetry = async (retryCount = 0, options = {}) => {
  const isServerless = isServerlessRuntime();
  const maxRetries =
    options.maxRetries !== undefined
      ? options.maxRetries
      : isServerless
        ? SERVERLESS_MAX_RETRIES
        : DEFAULT_MAX_RETRIES;
  const retryDelay =
    options.retryDelay !== undefined
      ? options.retryDelay
      : isServerless
        ? SERVERLESS_RETRY_DELAY
        : DEFAULT_RETRY_DELAY;
  const serverSelectionTimeoutMS =
    options.serverSelectionTimeoutMS || (isServerless ? 8000 : 30000);
  const socketTimeoutMS = isServerless ? 30000 : 60000;
  const epochAtStart = options.epoch ?? connectionEpoch;

  try {
    if (retryCount > 0) {
      logger.info(`MongoDB connection retry attempt ${retryCount}/${maxRetries}...`);
    }

    registerConnectionListeners();

    const connection = await mongoose.connect(env.MONGODB_URI, {
      autoIndex: env.NODE_ENV !== 'production',
      maxPoolSize: 10,
      minPoolSize: isServerless ? 0 : 2,
      serverSelectionTimeoutMS,
      socketTimeoutMS,
    });

    if (epochAtStart !== connectionEpoch) {
      return connection;
    }

    logger.info(`MongoDB Connected: ${connection.connection.host}`);
    return connection;
  } catch (error) {
    logger.error(`MongoDB Connection Failed: ${error.message}`);

    if (epochAtStart === connectionEpoch && retryCount < maxRetries) {
      logger.info(`Retrying MongoDB connection in ${retryDelay / 1000} seconds...`);
      await sleep(retryDelay);
      if (epochAtStart !== connectionEpoch) {
        throw error;
      }
      return connectWithRetry(retryCount + 1, { ...options, epoch: epochAtStart });
    }

    throw error;
  }
};

const connectDatabase = async (options = {}) => {
  if (mongoose.connection.readyState === 1) {
    registerConnectionListeners();
    return mongoose;
  }

  if (connectionPromise) {
    const inFlightMaxRetries = activeConnectMaxRetries;
    if (options.maxRetries === undefined && inFlightMaxRetries === 0) {
      const epochBeforeAwait = connectionEpoch;
      try {
        return await connectionPromise;
      } catch (err) {
        if (epochBeforeAwait !== connectionEpoch) {
          throw err;
        }
        if (mongoose.connection.readyState === 1) {
          return mongoose;
        }
        return connectDatabase(options);
      }
    }
    return connectionPromise;
  }

  const isServerless = isServerlessRuntime();
  const effectiveMaxRetries =
    options.maxRetries !== undefined
      ? options.maxRetries
      : isServerless
        ? SERVERLESS_MAX_RETRIES
        : DEFAULT_MAX_RETRIES;

  const epoch = connectionEpoch;
  isConnecting = true;
  activeConnectMaxRetries = effectiveMaxRetries;

  const pending = connectWithRetry(0, { ...options, epoch }).finally(() => {
    if (connectionPromise === pending) {
      connectionPromise = null;
      isConnecting = false;
      activeConnectMaxRetries = null;
    }
  });

  connectionPromise = pending;
  return pending;
};

/**
 * Disconnect MongoDB
 */
export const disconnectDatabase = async () => {
  connectionEpoch += 1;
  connectionPromise = null;
  isConnecting = false;
  activeConnectMaxRetries = null;

  try {
    await mongoose.disconnect();
    logger.info('MongoDB Connection Closed');
  } catch (error) {
    logger.error(`Error closing MongoDB connection: ${error.message}`);
  }
};

export const resetConnectionStateForTests = () => {
  connectionEpoch += 1;
  connectionPromise = null;
  isConnecting = false;
  activeConnectMaxRetries = null;
};

export default connectDatabase;
