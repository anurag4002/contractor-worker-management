import fs from 'fs';
import path from 'path';

import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';

import env from '../../config/env.js';

const isVercel = process.env.VERCEL === '1';
const logDirectory = path.resolve('logs');

if (!isVercel) {
  try {
    if (!fs.existsSync(logDirectory)) {
      fs.mkdirSync(logDirectory, {
        recursive: true,
      });
    }
  } catch {
    // Ignore filesystem errors (e.g., read-only environments)
  }
}

const logFormat = winston.format.combine(
    winston.format.timestamp({
        format: 'YYYY-MM-DD HH:mm:ss',
    }),

    winston.format.errors({
        stack: true,
    }),

    winston.format.printf(
        ({ timestamp, level, message, stack }) => {
            return stack
                ? `[${timestamp}] ${level.toUpperCase()}: ${stack}`
                : `[${timestamp}] ${level.toUpperCase()}: ${message}`;
        }
    )
);

const consoleTransport = new winston.transports.Console({
    level:
        env.NODE_ENV === 'production'
            ? 'info'
            : 'debug',

    format: winston.format.combine(
        winston.format.colorize(),
        logFormat
    ),
});

let useFileTransports = false;
if (!isVercel) {
  try {
    fs.accessSync(logDirectory, fs.constants.W_OK);
    useFileTransports = true;
  } catch {
    useFileTransports = false;
  }
}

const transports = [consoleTransport];

if (useFileTransports) {
  const combinedTransport =
      new DailyRotateFile({
          dirname: 'logs/combined',

          filename: '%DATE%.log',

          datePattern: 'YYYY-MM-DD',

          maxFiles: '30d',

          zippedArchive: true,

          level: 'info',
      });

  const errorTransport =
      new DailyRotateFile({
          dirname: 'logs/error',

          filename: '%DATE%.log',

          datePattern: 'YYYY-MM-DD',

          maxFiles: '60d',

          zippedArchive: true,

          levels: {
    error: 0,
    warn: 1,
    info: 2,
    http: 3,
    debug: 4,
  },

  level:
    env.NODE_ENV === 'production'
      ? 'info'
      : 'debug',
      });

  transports.push(combinedTransport, errorTransport);
}

const logger = winston.createLogger({
    level: 'info',

    format: logFormat,

    transports,

    exitOnError: false,
});

export default logger;