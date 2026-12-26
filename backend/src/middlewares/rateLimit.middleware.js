import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many registration attempts. Please try again later.',
  },
  keyGenerator: (req) => ipKeyGenerator(req.ip),
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many login attempts. Please try again later.',
  },
  keyGenerator: (req) => ipKeyGenerator(req.ip),
});

export const passwordResetValidateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many password reset validation attempts. Please try again later.',
  },
  keyGenerator: (req) => ipKeyGenerator(req.ip),
});
