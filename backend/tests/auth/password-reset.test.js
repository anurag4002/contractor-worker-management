import { jest } from '@jest/globals';
import request from 'supertest';

import env from '../../src/config/env.js';
import authRepository from '../../src/repositories/auth.repository.js';
import logger from '../../src/common/logger/logger.js';
import { comparePassword } from '../../src/common/utils/password.util.js';
import {
  BREVO_SMTP_EMAIL_URL,
  sendEmail,
  sendPasswordResetEmail,
} from '../../src/services/email.service.js';
import {
  PASSWORD_RESET_EMAIL_SUBJECT,
  buildPasswordResetEmailTemplate,
} from '../../src/templates/passwordReset.template.js';

let app;

const GENERIC_MESSAGE =
  'If an account exists with this email, a password reset link has been sent.';
const VALID_WEBHOOK_URL = 'https://mailer.example.com/webhooks/password-reset';
const VALID_FRONTEND_URL = 'https://app.example.com';
const VALID_PROD_VERCEL_URL = 'https://contractor-worker-management.vercel.app';
const TEST_BREVO_API_KEY = 'xkeysib-test-brevo-api-key-secret';
const TEST_BREVO_SENDER_EMAIL = 'no-reply@contractor-app.example.com';
const TEST_BREVO_SENDER_NAME = 'Contractor Worker Management';

const createStatefulUserStore = (initialUsers = []) => {
  const users = initialUsers.map((u) => ({ ...u }));

  return {
    users,
    findByEmail(email) {
      return users.find((u) => u.email === email && !u.isDeleted) || null;
    },
    findByTokenId(tokenId) {
      return (
        users.find(
          (u) => u.passwordResetTokenId === tokenId && !u.isDeleted
        ) || null
      );
    },
    saveResetToken(userId, tokenId, hash, expires) {
      const user = users.find((u) => u._id === userId);
      if (!user) return null;
      user.passwordResetTokenId = tokenId;
      user.passwordResetTokenHash = hash;
      user.passwordResetTokenExpires = expires;
      return { ...user };
    },
    clearResetTokenById(userId, tokenId) {
      const user = users.find(
        (u) => u._id === userId && u.passwordResetTokenId === tokenId
      );
      if (!user) return null;
      user.passwordResetTokenId = null;
      user.passwordResetTokenHash = null;
      user.passwordResetTokenExpires = null;
      return { ...user };
    },
    consumeResetTokenAndUpdatePassword(
      userId,
      tokenId,
      hashedPassword,
      now = new Date()
    ) {
      const user = users.find(
        (u) =>
          u._id === userId &&
          !u.isDeleted &&
          u.passwordResetTokenId === tokenId &&
          u.passwordResetTokenExpires &&
          new Date(u.passwordResetTokenExpires).getTime() > now.getTime()
      );
      if (!user) return null;
      user.password = hashedPassword;
      user.passwordChangedAt = now;
      user.refreshTokenHash = null;
      user.passwordResetTokenId = null;
      user.passwordResetTokenHash = null;
      user.passwordResetTokenExpires = null;
      return { ...user };
    },
  };
};

const extractTokenFromFetchCall = (fetchSpy, callIndex = 0) => {
  const payload = JSON.parse(fetchSpy.mock.calls[callIndex][1].body);
  const textBody = payload.textContent ?? payload.text ?? '';
  const match = textBody.match(/token=([^\s]+)/);
  return { payload, token: match?.[1] || null };
};

const collectAllLogStrings = (spies) =>
  spies
    .flatMap((spy) => spy.mock.calls)
    .map((args) => JSON.stringify(args))
    .join('\n');

describe('Password reset security flow (/api/v1/auth/forgot-password & /reset-password)', () => {
  const envBackup = {};
  let originalFetch;

  beforeAll(async () => {
    envBackup.JWT_SECRET = env.JWT_SECRET;
    envBackup.JWT_REFRESH_SECRET = env.JWT_REFRESH_SECRET;
    env.JWT_SECRET = env.JWT_SECRET || 'test-access-secret-key-1234567890';
    env.JWT_REFRESH_SECRET =
      env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-1234567890';
    originalFetch = global.fetch;
    app = (await import('../../src/app.js')).default;
  });

  afterAll(() => {
    env.JWT_SECRET = envBackup.JWT_SECRET;
    env.JWT_REFRESH_SECRET = envBackup.JWT_REFRESH_SECRET;
    global.fetch = originalFetch;
  });

  beforeEach(() => {
    envBackup.NODE_ENV = process.env.NODE_ENV;
    envBackup.FRONTEND_URL = process.env.FRONTEND_URL;
    envBackup.CLIENT_URL = process.env.CLIENT_URL;
    envBackup.PASSWORD_RESET_EMAIL_WEBHOOK_URL =
      process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL;
    envBackup.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN =
      process.env.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN;
    envBackup.BREVO_API_KEY = process.env.BREVO_API_KEY;
    envBackup.BREVO_SENDER_EMAIL = process.env.BREVO_SENDER_EMAIL;
    envBackup.BREVO_SENDER_NAME = process.env.BREVO_SENDER_NAME;

    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = VALID_FRONTEND_URL;
    delete process.env.CLIENT_URL;
    delete process.env.BREVO_API_KEY;
    delete process.env.BREVO_SENDER_EMAIL;
    delete process.env.BREVO_SENDER_NAME;
    process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL = VALID_WEBHOOK_URL;
    process.env.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN = 'super-secret-webhook-key';
  });

  afterEach(() => {
    if (envBackup.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = envBackup.NODE_ENV;

    if (envBackup.FRONTEND_URL === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = envBackup.FRONTEND_URL;

    if (envBackup.CLIENT_URL === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = envBackup.CLIENT_URL;

    if (envBackup.PASSWORD_RESET_EMAIL_WEBHOOK_URL === undefined) {
      delete process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL;
    } else {
      process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL =
        envBackup.PASSWORD_RESET_EMAIL_WEBHOOK_URL;
    }

    if (envBackup.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN === undefined) {
      delete process.env.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN;
    } else {
      process.env.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN =
        envBackup.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN;
    }

    for (const key of [
      'BREVO_API_KEY',
      'BREVO_SENDER_EMAIL',
      'BREVO_SENDER_NAME',
    ]) {
      if (envBackup[key] === undefined) delete process.env[key];
      else process.env[key] = envBackup[key];
    }

    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('never exposes resetToken in forgot-password responses in development or production and never logs sensitive data', async () => {
    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        password: '$2b$10$old-password-hash',
        refreshTokenHash: '$2b$10$existing-refresh-hash',
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );

    const logSpies = [
      jest.spyOn(logger, 'info').mockImplementation(() => logger),
      jest.spyOn(logger, 'warn').mockImplementation(() => logger),
      jest.spyOn(logger, 'error').mockImplementation(() => logger),
    ];

    const fetchSpy = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchSpy;

    for (const nodeEnv of ['development', 'production']) {
      process.env.NODE_ENV = nodeEnv;
      const res = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'Contractor@Example.com' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        statusCode: 200,
        message: GENERIC_MESSAGE,
        data: {
          message: GENERIC_MESSAGE,
        },
      });
      expect(res.body.data.resetToken).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('resetToken');
      expect(JSON.stringify(res.body)).not.toContain('/reset-password');
    }

    const { token, payload } = extractTokenFromFetchCall(fetchSpy, 0);
    expect(token).toBeTruthy();
    expect(payload.text).toContain(`${VALID_FRONTEND_URL}/reset-password?token=`);
    expect(fetchSpy.mock.calls[0][1].redirect).toBe('error');
    expect(fetchSpy.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);

    const logged = collectAllLogStrings(logSpies);
    expect(logged).not.toContain(token);
    expect(logged).not.toContain('/reset-password');
    expect(logged).not.toContain('Reset your password');
    expect(logged).not.toContain('super-secret-webhook-key');
  });

  it('returns the exact same generic response for registered and unregistered emails', async () => {
    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Registered User',
        email: 'registered@example.com',
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );

    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });

    const registeredRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'registered@example.com' });

    const unregisteredRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'unknown@example.com' });

    expect(registeredRes.status).toBe(200);
    expect(unregisteredRes.status).toBe(200);
    expect(registeredRes.body).toEqual(unregisteredRes.body);
  });

  it('logs a sanitized server-side configuration error, leaves no active token, and does not log payloads when email delivery is unconfigured', async () => {
    delete process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL;

    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        passwordResetTokenId: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpires: null,
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    const saveSpy = jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );

    const loggerInfoSpy = jest
      .spyOn(logger, 'info')
      .mockImplementation(() => logger);
    const loggerErrorSpy = jest
      .spyOn(logger, 'error')
      .mockImplementation(() => logger);
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy;

    for (const nodeEnv of ['development', 'production']) {
      process.env.NODE_ENV = nodeEnv;

      const res = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'contractor@example.com' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        statusCode: 200,
        message: GENERIC_MESSAGE,
        data: { message: GENERIC_MESSAGE },
      });
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(store.users[0].passwordResetTokenId).toBeNull();
    expect(store.users[0].passwordResetTokenHash).toBeNull();
    expect(store.users[0].passwordResetTokenExpires).toBeNull();

    expect(loggerErrorSpy).toHaveBeenCalled();
    const logged = collectAllLogStrings([loggerInfoSpy, loggerErrorSpy]);
    expect(logged).not.toContain('contractor@example.com');
    expect(logged).not.toContain('/reset-password');
    expect(logged).not.toContain('Reset your password');
  });

  it('clears the failed token when webhook delivery fails without invalidating newer concurrent reset requests', async () => {
    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        password: '$2b$10$old-password-hash',
        refreshTokenHash: '$2b$10$active-refresh-hash',
        passwordResetTokenId: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpires: null,
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    jest
      .spyOn(authRepository, 'findUserByPasswordResetTokenId')
      .mockImplementation((tokenId) =>
        Promise.resolve(store.findByTokenId(tokenId))
      );
    jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    const clearByIdSpy = jest
      .spyOn(authRepository, 'clearPasswordResetTokenById')
      .mockImplementation((...args) =>
        Promise.resolve(store.clearResetTokenById(...args))
      );
    jest
      .spyOn(authRepository, 'consumePasswordResetTokenAndUpdatePassword')
      .mockImplementation((...args) =>
        Promise.resolve(store.consumeResetTokenAndUpdatePassword(...args))
      );

    const loggerErrorSpy = jest
      .spyOn(logger, 'error')
      .mockImplementation(() => logger);

    // 1. Single delivery failure (HTTP 500) leaves no active token and preserves refreshTokenHash
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });

    const failRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });

    expect(failRes.status).toBe(200);
    expect(failRes.body).toEqual({
      success: true,
      statusCode: 200,
      message: GENERIC_MESSAGE,
      data: { message: GENERIC_MESSAGE },
    });
    expect(clearByIdSpy).toHaveBeenCalledTimes(1);
    expect(store.users[0].passwordResetTokenId).toBeNull();
    expect(store.users[0].passwordResetTokenHash).toBeNull();
    expect(store.users[0].refreshTokenHash).toBe('$2b$10$active-refresh-hash');

    // 2. Concurrent request safety: request A stalls & fails while request B succeeds
    let releaseFirstFetch;
    const firstFetchGate = new Promise((resolve) => {
      releaseFirstFetch = resolve;
    });
    let markFirstFetchStarted;
    const firstFetchStarted = new Promise((resolve) => {
      markFirstFetchStarted = resolve;
    });

    let callNumber = 0;
    const fetchSpy = jest.fn().mockImplementation(async (_url, options) => {
      callNumber += 1;
      expect(options.redirect).toBe('error');
      if (callNumber === 1) {
        markFirstFetchStarted();
        await firstFetchGate;
        throw new Error('ECONNRESET');
      }
      return { ok: true, status: 200 };
    });
    global.fetch = fetchSpy;

    const reqA = request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' })
      .then((res) => res);

    await firstFetchStarted;

    const resB = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });
    expect(resB.status).toBe(200);

    releaseFirstFetch();
    const resA = await reqA;
    expect(resA.status).toBe(200);
    expect(resA.body).toEqual(resB.body);

    const { token: tokenA } = extractTokenFromFetchCall(fetchSpy, 0);
    const { token: tokenB } = extractTokenFromFetchCall(fetchSpy, 1);
    expect(tokenA).not.toBe(tokenB);

    // Token A must fail, while newer Token B must still succeed
    const resetWithA = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: tokenA, password: 'NewPassword@123' });
    expect(resetWithA.status).toBe(400);

    const resetWithB = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: tokenB, password: 'NewPassword@123' });
    expect(resetWithB.status).toBe(200);

    const logged = collectAllLogStrings([loggerErrorSpy]);
    expect(logged).not.toContain(tokenA);
    expect(logged).not.toContain(tokenB);
    expect(logged).not.toContain('super-secret-webhook-key');
  });

  it('enforces HTTPS, rejects credentials and loopback hosts for webhook URL in production, and aborts hung webhooks on bounded timeout', async () => {
    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        passwordResetTokenId: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpires: null,
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    const saveSpy = jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    const clearByIdSpy = jest
      .spyOn(authRepository, 'clearPasswordResetTokenById')
      .mockImplementation((...args) =>
        Promise.resolve(store.clearResetTokenById(...args))
      );
    const loggerErrorSpy = jest
      .spyOn(logger, 'error')
      .mockImplementation(() => logger);

    const fetchSpy = jest.fn();
    global.fetch = fetchSpy;

    for (const badWebhookUrl of [
      'http://mailer.example.com/webhook',
      'https://user:pass@mailer.example.com/webhook',
      'https://localhost:3000/webhook',
      'https://127.0.0.1/webhook',
      'https://[::1]/webhook',
      'https://mailer.example.com/webhook?key=secret',
      'not-a-url',
    ]) {
      process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL = badWebhookUrl;
      const badRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'contractor@example.com' });
      expect(badRes.status).toBe(500);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(saveSpy).not.toHaveBeenCalled();
    }

    // Hung webhook is aborted via AbortSignal after bounded timeout and returns generic 200
    process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL = VALID_WEBHOOK_URL;
    global.fetch = jest.fn().mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            const abortError = new Error('The operation was aborted.');
            abortError.name = 'AbortError';
            reject(abortError);
          });
        })
    );

    const timeoutRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });

    expect(timeoutRes.status).toBe(200);
    expect(timeoutRes.body).toEqual({
      success: true,
      statusCode: 200,
      message: GENERIC_MESSAGE,
      data: { message: GENERIC_MESSAGE },
    });
    expect(clearByIdSpy).toHaveBeenCalledTimes(1);
    expect(store.users[0].passwordResetTokenId).toBeNull();
    expect(store.users[0].passwordResetTokenHash).toBeNull();
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      '[FORGOT_PASSWORD] Password reset email delivery request failed.',
      expect.objectContaining({
        errorName: 'AbortError',
        timedOut: true,
      })
    );
  });

  it('minimizes response timing differences between registered and unregistered emails', async () => {
    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Registered User',
        email: 'registered@example.com',
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });

    const t0 = Date.now();
    const resUnknown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'missing@example.com' });
    const unknownElapsed = Date.now() - t0;

    const t1 = Date.now();
    const resKnown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'registered@example.com' });
    const knownElapsed = Date.now() - t1;

    expect(resUnknown.status).toBe(200);
    expect(resKnown.status).toBe(200);
    expect(resUnknown.body).toEqual(resKnown.body);
    expect(unknownElapsed).toBeGreaterThanOrEqual(200);
    expect(knownElapsed).toBeGreaterThanOrEqual(200);
  });

  it('resolves FRONTEND_URL or CLIENT_URL, never falls back to localhost in production, and rejects untrusted URLs', async () => {
    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    const saveSpy = jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    jest.spyOn(logger, 'error').mockImplementation(() => logger);

    // Falls back to CLIENT_URL when FRONTEND_URL is not set
    delete process.env.FRONTEND_URL;
    process.env.CLIENT_URL = 'https://client.example.com/';
    const fetchSpy = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchSpy;

    const clientUrlRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });
    expect(clientUrlRes.status).toBe(200);
    const { payload: clientUrlPayload } = extractTokenFromFetchCall(fetchSpy, 0);
    expect(clientUrlPayload.text).toContain(
      'https://client.example.com/reset-password?token='
    );

    // Never falls back to localhost in production when both FRONTEND_URL and CLIENT_URL are unset
    delete process.env.FRONTEND_URL;
    delete process.env.CLIENT_URL;
    saveSpy.mockClear();
    fetchSpy.mockClear();

    const missingProdUrlRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });
    expect(missingProdUrlRes.status).toBe(500);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saveSpy).not.toHaveBeenCalled();

    // Rejects untrusted / non-HTTPS / localhost URLs in production
    for (const badUrl of [
      'http://localhost:5173',
      'http://app.example.com',
      'javascript:alert(1)',
      'https://user:pass@app.example.com',
      'https://app.example.com?redirect=evil',
      'not-a-url',
    ]) {
      process.env.FRONTEND_URL = badUrl;
      const badRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'contractor@example.com' });
      expect(badRes.status).toBe(500);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(saveSpy).not.toHaveBeenCalled();
    }

    // Allows localhost fallback in non-production when neither env var is set
    process.env.NODE_ENV = 'development';
    delete process.env.FRONTEND_URL;
    delete process.env.CLIENT_URL;

    const devRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });
    expect(devRes.status).toBe(200);
    const { payload: devPayload } = extractTokenFromFetchCall(fetchSpy, 0);
    expect(devPayload.text).toContain(
      'http://localhost:5173/reset-password?token='
    );
  });

  it('completes password reset once, rejects token reuse, and rejects expired tokens', async () => {
    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        password: '$2b$10$old-password-hash',
        refreshTokenHash: '$2b$10$old-refresh-hash',
        passwordResetTokenId: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpires: null,
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    jest
      .spyOn(authRepository, 'findUserByPasswordResetTokenId')
      .mockImplementation((tokenId) =>
        Promise.resolve(store.findByTokenId(tokenId))
      );
    jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    jest
      .spyOn(authRepository, 'clearPasswordResetTokenById')
      .mockImplementation((...args) =>
        Promise.resolve(store.clearResetTokenById(...args))
      );
    jest
      .spyOn(authRepository, 'consumePasswordResetTokenAndUpdatePassword')
      .mockImplementation((...args) =>
        Promise.resolve(store.consumeResetTokenAndUpdatePassword(...args))
      );

    const fetchSpy = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchSpy;

    // 1. Request reset -> extract token from webhook payload
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });
    expect(forgotRes.status).toBe(200);

    const { token } = extractTokenFromFetchCall(fetchSpy, 0);
    expect(token).toBeTruthy();

    // Token stored in DB must be hashed (never equal to plaintext secret)
    const [, secret] = token.split('.');
    expect(store.users[0].passwordResetTokenHash).not.toBe(secret);
    expect(
      await comparePassword(secret, store.users[0].passwordResetTokenHash)
    ).toBe(true);

    // 2. Tampered secret must be rejected without consuming token
    const tamperedToken = `${token.split('.')[0]}.wrongsecretvalue`;
    const tamperedRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: tamperedToken, password: 'NewPassword@123' });
    expect(tamperedRes.status).toBe(400);

    // 3. Valid token resets password and invalidates refreshTokenHash + reset token
    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'NewPassword@123' });
    expect(resetRes.status).toBe(200);
    expect(
      await comparePassword('NewPassword@123', store.users[0].password)
    ).toBe(true);
    expect(store.users[0].refreshTokenHash).toBeNull();
    expect(store.users[0].passwordResetTokenId).toBeNull();
    expect(store.users[0].passwordResetTokenHash).toBeNull();

    // 4. Token reuse must fail
    const reuseRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'AnotherPassword@123' });
    expect(reuseRes.status).toBe(400);

    // 5. Expired token must be rejected and cleared
    const forgotRes2 = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });
    expect(forgotRes2.status).toBe(200);
    const { token: expiredToken } = extractTokenFromFetchCall(fetchSpy, 1);

    store.users[0].passwordResetTokenExpires = new Date(Date.now() - 60_000);
    const expiredRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: expiredToken, password: 'ExpiredPassword@123' });

    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.message).toBe('Token has expired.');
    expect(store.users[0].passwordResetTokenId).toBeNull();
    expect(store.users[0].passwordResetTokenHash).toBeNull();
  });
});

describe('Brevo transactional email integration & password reset template', () => {
  const envBackup = {};
  let originalFetch;

  beforeAll(async () => {
    envBackup.JWT_SECRET = env.JWT_SECRET;
    envBackup.JWT_REFRESH_SECRET = env.JWT_REFRESH_SECRET;
    env.JWT_SECRET = env.JWT_SECRET || 'test-access-secret-key-1234567890';
    env.JWT_REFRESH_SECRET =
      env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-1234567890';
    originalFetch = global.fetch;
    if (!app) {
      app = (await import('../../src/app.js')).default;
    }
  });

  afterAll(() => {
    env.JWT_SECRET = envBackup.JWT_SECRET;
    env.JWT_REFRESH_SECRET = envBackup.JWT_REFRESH_SECRET;
    global.fetch = originalFetch;
  });

  beforeEach(() => {
    for (const key of [
      'NODE_ENV',
      'FRONTEND_URL',
      'CLIENT_URL',
      'BREVO_API_KEY',
      'BREVO_SENDER_EMAIL',
      'BREVO_SENDER_NAME',
      'PASSWORD_RESET_EMAIL_WEBHOOK_URL',
      'PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN',
    ]) {
      envBackup[key] = process.env[key];
    }

    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = VALID_PROD_VERCEL_URL;
    delete process.env.CLIENT_URL;
    delete process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL;
    delete process.env.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN;
    process.env.BREVO_API_KEY = TEST_BREVO_API_KEY;
    process.env.BREVO_SENDER_EMAIL = TEST_BREVO_SENDER_EMAIL;
    process.env.BREVO_SENDER_NAME = TEST_BREVO_SENDER_NAME;
  });

  afterEach(() => {
    for (const key of [
      'NODE_ENV',
      'FRONTEND_URL',
      'CLIENT_URL',
      'BREVO_API_KEY',
      'BREVO_SENDER_EMAIL',
      'BREVO_SENDER_NAME',
      'PASSWORD_RESET_EMAIL_WEBHOOK_URL',
      'PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN',
    ]) {
      if (envBackup[key] === undefined) delete process.env[key];
      else process.env[key] = envBackup[key];
    }

    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('builds responsive HTML and plain-text reset email templates with escaped dynamic values', () => {
    const template = buildPasswordResetEmailTemplate({
      userName: '<script>alert("xss")</script> & Co',
      resetLink: `${VALID_PROD_VERCEL_URL}/reset-password?token=abc.def`,
      expiryMinutes: 15,
      currentYear: 2026,
    });

    expect(template.subject).toBe(PASSWORD_RESET_EMAIL_SUBJECT);
    expect(template.htmlContent).toContain('#0F172A');
    expect(template.htmlContent).toContain('#FFFFFF');
    expect(template.htmlContent).toContain('#3B82F6');
    expect(template.htmlContent).toContain('max-width:600px');
    expect(template.htmlContent).toContain('role="presentation"');
    expect(template.htmlContent).toContain('Reset My Password');
    expect(template.htmlContent).toContain('This link will expire in 15 minutes.');
    expect(template.htmlContent).toContain('Contractor Worker Management System');
    expect(template.htmlContent).toContain('&copy; 2026 All rights reserved.');
    expect(template.htmlContent).toContain(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; Co'
    );
    expect(template.htmlContent).not.toContain('<script>');
    expect(template.htmlContent).toContain(
      `${VALID_PROD_VERCEL_URL}/reset-password?token=abc.def`
    );

    expect(template.textContent).toContain(
      'Hello <script>alert("xss")</script> & Co,'
    );
    expect(template.textContent).toContain(
      `${VALID_PROD_VERCEL_URL}/reset-password?token=abc.def`
    );
    expect(template.textContent).toContain('This link will expire in 15 minutes.');
    expect(template.textContent).toContain('© 2026 All rights reserved.');
  });

  it('sends Brevo email with exact endpoint, headers, sender, payload, and handles HTTP 201 messageId', async () => {
    const fetchSpy = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ messageId: '<brevo-msg-123@relay>' }),
    });
    global.fetch = fetchSpy;

    const result = await sendEmail({
      to: 'worker@example.com',
      subject: 'Test Subject',
      htmlContent: '<p>Hello</p>',
      textContent: 'Hello',
    });

    expect(result).toEqual({
      messageId: '<brevo-msg-123@relay>',
      statusCode: 201,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe(BREVO_SMTP_EMAIL_URL);
    expect(options.method).toBe('POST');
    expect(options.redirect).toBe('error');
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.headers).toEqual({
      accept: 'application/json',
      'api-key': TEST_BREVO_API_KEY,
      'content-type': 'application/json',
    });
    expect(JSON.parse(options.body)).toEqual({
      sender: {
        name: TEST_BREVO_SENDER_NAME,
        email: TEST_BREVO_SENDER_EMAIL,
      },
      to: [{ email: 'worker@example.com' }],
      subject: 'Test Subject',
      htmlContent: '<p>Hello</p>',
      textContent: 'Hello',
    });
  });

  it('uses Brevo in forgotPassword, builds production reset URL, avoids duplicate webhook delivery, and supports full reset', async () => {
    process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL = VALID_WEBHOOK_URL;
    process.env.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN = 'legacy-secret';

    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Anurag Kumar',
        email: 'contractor@example.com',
        password: '$2b$10$old-password-hash',
        refreshTokenHash: '$2b$10$active-refresh-hash',
        passwordResetTokenId: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpires: null,
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    jest
      .spyOn(authRepository, 'findUserByPasswordResetTokenId')
      .mockImplementation((tokenId) =>
        Promise.resolve(store.findByTokenId(tokenId))
      );
    jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    jest
      .spyOn(authRepository, 'consumePasswordResetTokenAndUpdatePassword')
      .mockImplementation((...args) =>
        Promise.resolve(store.consumeResetTokenAndUpdatePassword(...args))
      );

    const logSpies = [
      jest.spyOn(logger, 'info').mockImplementation(() => logger),
      jest.spyOn(logger, 'warn').mockImplementation(() => logger),
      jest.spyOn(logger, 'error').mockImplementation(() => logger),
    ];

    const fetchSpy = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ messageId: '<msg-prod-1@brevo>' }),
    });
    global.fetch = fetchSpy;

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });

    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body).toEqual({
      success: true,
      statusCode: 200,
      message: GENERIC_MESSAGE,
      data: { message: GENERIC_MESSAGE },
    });

    // Only Brevo called once; never duplicated to legacy webhook
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe(BREVO_SMTP_EMAIL_URL);

    const { payload, token } = extractTokenFromFetchCall(fetchSpy, 0);
    expect(token).toBeTruthy();
    expect(payload.sender).toEqual({
      name: TEST_BREVO_SENDER_NAME,
      email: TEST_BREVO_SENDER_EMAIL,
    });
    expect(payload.to).toEqual([{ email: 'contractor@example.com' }]);
    expect(payload.subject).toBe(PASSWORD_RESET_EMAIL_SUBJECT);
    expect(payload.textContent).toContain(
      `${VALID_PROD_VERCEL_URL}/reset-password?token=${token}`
    );
    expect(payload.htmlContent).toContain(
      `${VALID_PROD_VERCEL_URL}/reset-password?token=${token}`
    );

    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'NewPassword@123' });
    expect(resetRes.status).toBe(200);
    expect(
      await comparePassword('NewPassword@123', store.users[0].password)
    ).toBe(true);

    const logged = collectAllLogStrings(logSpies);
    expect(logged).not.toContain(TEST_BREVO_API_KEY);
    expect(logged).not.toContain(token);
    expect(logged).not.toContain('contractor@example.com');
    expect(logged).not.toContain('/reset-password');
  });

  it('handles missing or incomplete Brevo configuration without generating tokens or falling back to webhook', async () => {
    process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL = VALID_WEBHOOK_URL;
    delete process.env.BREVO_SENDER_EMAIL;

    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        passwordResetTokenId: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpires: null,
        isDeleted: false,
      },
    ]);

    const saveSpy = jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    const loggerErrorSpy = jest
      .spyOn(logger, 'error')
      .mockImplementation(() => logger);
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy;

    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      statusCode: 200,
      message: GENERIC_MESSAGE,
      data: { message: GENERIC_MESSAGE },
    });
    expect(saveSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      '[FORGOT_PASSWORD] Brevo email configuration is incomplete or invalid.'
    );
    expect(JSON.stringify(loggerErrorSpy.mock.calls)).not.toContain(
      TEST_BREVO_API_KEY
    );
  });

  it.each([
    [401, 'BREVO_UNAUTHORIZED', { message: 'Invalid api-key leaked detail' }],
    [403, 'BREVO_FORBIDDEN', { message: 'Sender forbidden detail' }],
    [400, 'BREVO_BAD_REQUEST', { message: 'Bad sender detail' }],
    [429, 'BREVO_RATE_LIMITED', { message: 'Rate limit detail' }],
    [500, 'BREVO_SERVER_ERROR', { message: 'Internal provider stack' }],
    [503, 'BREVO_SERVER_ERROR', { message: 'Service unavailable detail' }],
    [201, 'BREVO_UNEXPECTED_RESPONSE', { unexpected: 'no-message-id' }],
  ])(
    'cleans up token, avoids retries or webhook fallback, logs sanitized error, and returns generic 200 on Brevo HTTP %s (%s)',
    async (statusCode, expectedCode, responseJson) => {
      process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL = VALID_WEBHOOK_URL;

      const store = createStatefulUserStore([
        {
          _id: '507f1f77bcf86cd799439011',
          fullName: 'Contractor Admin',
          email: 'contractor@example.com',
          refreshTokenHash: '$2b$10$active-refresh-hash',
          passwordResetTokenId: null,
          passwordResetTokenHash: null,
          passwordResetTokenExpires: null,
          isDeleted: false,
        },
      ]);

      jest
        .spyOn(authRepository, 'findUserByEmail')
        .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
      jest
        .spyOn(authRepository, 'savePasswordResetToken')
        .mockImplementation((...args) =>
          Promise.resolve(store.saveResetToken(...args))
        );
      const clearByIdSpy = jest
        .spyOn(authRepository, 'clearPasswordResetTokenById')
        .mockImplementation((...args) =>
          Promise.resolve(store.clearResetTokenById(...args))
        );
      const loggerErrorSpy = jest
        .spyOn(logger, 'error')
        .mockImplementation(() => logger);

      const fetchSpy = jest.fn().mockResolvedValue({
        ok: statusCode >= 200 && statusCode < 300,
        status: statusCode,
        json: async () => responseJson,
      });
      global.fetch = fetchSpy;

      const res = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'contractor@example.com' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        statusCode: 200,
        message: GENERIC_MESSAGE,
        data: { message: GENERIC_MESSAGE },
      });

      // Single call only: no automatic retry, no webhook fallback
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][0]).toBe(BREVO_SMTP_EMAIL_URL);

      expect(clearByIdSpy).toHaveBeenCalledTimes(1);
      expect(store.users[0].passwordResetTokenId).toBeNull();
      expect(store.users[0].passwordResetTokenHash).toBeNull();
      expect(store.users[0].refreshTokenHash).toBe('$2b$10$active-refresh-hash');

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        '[FORGOT_PASSWORD] Brevo password reset email delivery failed.',
        expect.objectContaining({
          code: expectedCode,
          statusCode,
          timedOut: false,
        })
      );

      const logged = collectAllLogStrings([loggerErrorSpy]);
      expect(logged).not.toContain(TEST_BREVO_API_KEY);
      expect(logged).not.toContain('contractor@example.com');
      expect(logged).not.toContain('/reset-password');
      expect(logged).not.toContain(JSON.stringify(responseJson));
    }
  );

  it('handles Brevo network failure and bounded 5-second timeout while protecting concurrent reset requests', async () => {
    process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL = VALID_WEBHOOK_URL;

    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        password: '$2b$10$old-password-hash',
        refreshTokenHash: '$2b$10$active-refresh-hash',
        passwordResetTokenId: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpires: null,
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    jest
      .spyOn(authRepository, 'findUserByPasswordResetTokenId')
      .mockImplementation((tokenId) =>
        Promise.resolve(store.findByTokenId(tokenId))
      );
    jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    jest
      .spyOn(authRepository, 'clearPasswordResetTokenById')
      .mockImplementation((...args) =>
        Promise.resolve(store.clearResetTokenById(...args))
      );
    jest
      .spyOn(authRepository, 'consumePasswordResetTokenAndUpdatePassword')
      .mockImplementation((...args) =>
        Promise.resolve(store.consumeResetTokenAndUpdatePassword(...args))
      );
    const loggerErrorSpy = jest
      .spyOn(logger, 'error')
      .mockImplementation(() => logger);

    // 1. Concurrent request protection on network failure
    let releaseFirst;
    const firstGate = new Promise((r) => {
      releaseFirst = r;
    });
    let markFirstStarted;
    const firstStarted = new Promise((r) => {
      markFirstStarted = r;
    });

    let callIdx = 0;
    const concurrentFetch = jest.fn().mockImplementation(async () => {
      callIdx += 1;
      if (callIdx === 1) {
        markFirstStarted();
        await firstGate;
        throw new TypeError('fetch failed');
      }
      return {
        ok: true,
        status: 201,
        json: async () => ({ messageId: '<msg-concurrent-2@brevo>' }),
      };
    });
    global.fetch = concurrentFetch;

    const reqA = request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' })
      .then((r) => r);

    await firstStarted;

    const resB = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });
    expect(resB.status).toBe(200);

    releaseFirst();
    const resA = await reqA;
    expect(resA.status).toBe(200);
    expect(resA.body).toEqual(resB.body);

    const { token: tokenA } = extractTokenFromFetchCall(concurrentFetch, 0);
    const { token: tokenB } = extractTokenFromFetchCall(concurrentFetch, 1);

    const resetWithA = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: tokenA, password: 'NewPassword@123' });
    expect(resetWithA.status).toBe(400);

    const resetWithB = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: tokenB, password: 'NewPassword@123' });
    expect(resetWithB.status).toBe(200);

    // 2. Bounded 5-second timeout aborts sendPasswordResetEmail
    global.fetch = jest.fn().mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            const abortError = new Error('The operation was aborted.');
            abortError.name = 'AbortError';
            reject(abortError);
          });
        })
    );

    await expect(
      sendPasswordResetEmail({
        to: 'contractor@example.com',
        userName: 'Contractor Admin',
        resetLink: `${VALID_PROD_VERCEL_URL}/reset-password?token=tok.sec`,
        expiryMinutes: 15,
      })
    ).rejects.toMatchObject({
      name: 'EmailDeliveryError',
      code: 'BREVO_TIMEOUT',
      timedOut: true,
    });

    const logged = collectAllLogStrings([loggerErrorSpy]);
    expect(logged).not.toContain(TEST_BREVO_API_KEY);
    expect(logged).not.toContain(tokenA);
    expect(logged).not.toContain(tokenB);
  });

  it('validates active reset tokens without consuming them, rejects invalid/expired/consumed tokens, and enforces rate limiting', async () => {
    const store = createStatefulUserStore([
      {
        _id: '507f1f77bcf86cd799439011',
        fullName: 'Contractor Admin',
        email: 'contractor@example.com',
        password: '$2b$10$old-password-hash',
        refreshTokenHash: '$2b$10$active-refresh-hash',
        passwordResetTokenId: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpires: null,
        isDeleted: false,
      },
    ]);

    jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockImplementation((email) => Promise.resolve(store.findByEmail(email)));
    jest
      .spyOn(authRepository, 'findUserByPasswordResetTokenId')
      .mockImplementation((tokenId) =>
        Promise.resolve(store.findByTokenId(tokenId))
      );
    jest
      .spyOn(authRepository, 'savePasswordResetToken')
      .mockImplementation((...args) =>
        Promise.resolve(store.saveResetToken(...args))
      );
    jest
      .spyOn(authRepository, 'consumePasswordResetTokenAndUpdatePassword')
      .mockImplementation((...args) =>
        Promise.resolve(store.consumeResetTokenAndUpdatePassword(...args))
      );

    const fetchSpy = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ messageId: '<msg-validate@brevo>' }),
    });
    global.fetch = fetchSpy;

    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });

    const { token } = extractTokenFromFetchCall(fetchSpy, 0);

    // Valid token returns { valid: true } without consuming the token or exposing sensitive data
    const validateRes = await request(app)
      .post('/api/v1/auth/reset-password/validate')
      .set('X-Forwarded-For', '198.51.105.1')
      .send({ token });

    expect(validateRes.status).toBe(200);
    expect(validateRes.body).toEqual({
      success: true,
      statusCode: 200,
      message: 'Reset token is valid.',
      data: { valid: true },
    });
    expect(store.users[0].passwordResetTokenId).toBe(token.split('.')[0]);

    // Token remains usable for actual reset after validation
    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'NewPassword@123' });
    expect(resetRes.status).toBe(200);

    // Consumed token fails validation
    const consumedValidateRes = await request(app)
      .post('/api/v1/auth/reset-password/validate')
      .set('X-Forwarded-For', '198.51.105.1')
      .send({ token });
    expect(consumedValidateRes.status).toBe(400);

    // Expired token fails validation
    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'contractor@example.com' });
    const { token: expiredToken } = extractTokenFromFetchCall(fetchSpy, 1);
    store.users[0].passwordResetTokenExpires = new Date(Date.now() - 60_000);

    const expiredValidateRes = await request(app)
      .post('/api/v1/auth/reset-password/validate')
      .set('X-Forwarded-For', '198.51.105.1')
      .send({ token: expiredToken });
    expect(expiredValidateRes.status).toBe(400);
    expect(expiredValidateRes.body.message).toBe('Token has expired.');

    // Rate limiter triggers 429 after 20 validation attempts from same IP
    for (let i = 0; i < 20; i += 1) {
      await request(app)
        .post('/api/v1/auth/reset-password/validate')
        .set('X-Forwarded-For', '198.51.105.99')
        .send({ token: 'bad.token' });
    }
    const rateLimitedRes = await request(app)
      .post('/api/v1/auth/reset-password/validate')
      .set('X-Forwarded-For', '198.51.105.99')
      .send({ token: 'bad.token' });
    expect(rateLimitedRes.status).toBe(429);
  });
});
