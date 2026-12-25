import { jest } from '@jest/globals';
import request from 'supertest';
import { OAuth2Client } from 'google-auth-library';

import env from '../../src/config/env.js';
import authRepository from '../../src/repositories/auth.repository.js';
import Tenant from '../../src/models/Tenant.js';
import { hashPassword } from '../../src/common/utils/password.util.js';
import { verifyAccessToken, verifyRefreshToken } from '../../src/common/utils/jwt.util.js';

const TEST_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
const TEST_CREDENTIAL = 'valid.google.idtoken';

let app;
let ipCounter = 1;
const nextIp = () => `198.51.100.${ipCounter++}`;

const buildGooglePayload = (overrides = {}) => ({
  iss: 'https://accounts.google.com',
  aud: TEST_CLIENT_ID,
  exp: Math.floor(Date.now() / 1000) + 3600,
  iat: Math.floor(Date.now() / 1000),
  sub: 'google-sub-123456',
  email: 'contractor@example.com',
  email_verified: true,
  name: 'Contractor Admin',
  picture: 'https://lh3.googleusercontent.com/a/avatar',
  ...overrides,
});

const buildLinkedUser = (overrides = {}) => ({
  _id: '507f1f77bcf86cd799439011',
  fullName: 'Contractor Admin',
  email: 'contractor@example.com',
  mobileNumber: '9876543210',
  username: 'contractor_admin',
  password: '$2b$10$secret-hashed-password',
  googleId: 'google-sub-123456',
  refreshTokenHash: '$2b$10$secret-refresh-hash',
  passwordResetTokenHash: '$2b$10$secret-reset-hash',
  status: 'ACTIVE',
  isDeleted: false,
  failedLoginAttempts: 0,
  lockUntil: null,
  role: {
    _id: '507f1f77bcf86cd799439021',
    code: 'TENANT_ADMIN',
    name: 'Tenant Admin',
    status: 'ACTIVE',
    isDeleted: false,
    permissions: [{ code: 'WORKER_READ' }],
  },
  tenant: {
    _id: '507f1f77bcf86cd799439031',
    companyName: 'Acme Builders',
    status: 'ACTIVE',
    isDeleted: false,
  },
  ...overrides,
});

const mockValidGoogleVerify = (payloadOverrides = {}) =>
  jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
    getPayload: () => buildGooglePayload(payloadOverrides),
  });

const postGoogle = (body, ip = nextIp()) =>
  request(app)
    .post('/api/v1/auth/google')
    .set('X-Forwarded-For', ip)
    .send(body);

describe('POST /api/v1/auth/google', () => {
  let originalClientId;
  let originalJwtSecret;
  let originalRefreshSecret;

  beforeAll(async () => {
    originalJwtSecret = env.JWT_SECRET;
    originalRefreshSecret = env.JWT_REFRESH_SECRET;
    env.JWT_SECRET = env.JWT_SECRET || 'test-access-secret-key-1234567890';
    env.JWT_REFRESH_SECRET = env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-1234567890';
    app = (await import('../../src/app.js')).default;
  });

  afterAll(() => {
    env.JWT_SECRET = originalJwtSecret;
    env.JWT_REFRESH_SECRET = originalRefreshSecret;
  });

  beforeEach(() => {
    originalClientId = env.GOOGLE_CLIENT_ID;
    env.GOOGLE_CLIENT_ID = TEST_CLIENT_ID;
  });

  afterEach(() => {
    env.GOOGLE_CLIENT_ID = originalClientId;
    jest.restoreAllMocks();
  });

  it('logs in an existing linked active user and returns the same structure as /login without sensitive fields', async () => {
    const user = buildLinkedUser({ failedLoginAttempts: 2 });
    mockValidGoogleVerify();

    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(user);
    jest.spyOn(authRepository, 'findUserById').mockResolvedValue(user);
    const saveRefreshSpy = jest
      .spyOn(authRepository, 'saveRefreshToken')
      .mockResolvedValue(user);
    const updateLastLoginSpy = jest
      .spyOn(authRepository, 'updateLastLogin')
      .mockResolvedValue(user);
    const resetFailedSpy = jest
      .spyOn(authRepository, 'resetFailedLoginAttempts')
      .mockResolvedValue(user);

    const res = await postGoogle({ credential: TEST_CREDENTIAL });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.statusCode).toBe(200);
    expect(res.body.message).toBe('Login successful.');
    expect(Object.keys(res.body.data).sort()).toEqual([
      'accessToken',
      'refreshToken',
      'tenantId',
      'user',
    ]);

    const accessDecoded = verifyAccessToken(res.body.data.accessToken);
    const refreshDecoded = verifyRefreshToken(res.body.data.refreshToken);
    expect(accessDecoded).toMatchObject({
      userId: user._id,
      email: user.email,
      role: 'TENANT_ADMIN',
      tenantId: user.tenant._id,
    });
    expect(refreshDecoded).toMatchObject({
      userId: user._id,
      email: user.email,
      role: 'TENANT_ADMIN',
      tenantId: user.tenant._id,
    });

    expect(resetFailedSpy).toHaveBeenCalledWith(user._id);
    expect(saveRefreshSpy).toHaveBeenCalledTimes(1);
    expect(saveRefreshSpy.mock.calls[0][0]).toBe(user._id);
    expect(saveRefreshSpy.mock.calls[0][1]).not.toBe(res.body.data.refreshToken);
    expect(updateLastLoginSpy).toHaveBeenCalledWith(user._id);

    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.refreshTokenHash).toBeUndefined();
    expect(res.body.data.user.passwordResetTokenHash).toBeUndefined();
    expect(res.body.data.user.googleId).toBeUndefined();
  });

  it('allows SUPER_ADMIN login with tenant null', async () => {
    const superAdmin = buildLinkedUser({
      tenant: null,
      role: {
        _id: '507f1f77bcf86cd799439099',
        code: 'SUPER_ADMIN',
        status: 'ACTIVE',
        isDeleted: false,
        permissions: [],
      },
    });
    mockValidGoogleVerify();
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(superAdmin);
    jest.spyOn(authRepository, 'findUserById').mockResolvedValue(superAdmin);
    jest.spyOn(authRepository, 'saveRefreshToken').mockResolvedValue(superAdmin);
    jest.spyOn(authRepository, 'updateLastLogin').mockResolvedValue(superAdmin);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(superAdmin);

    const res = await postGoogle({ credential: TEST_CREDENTIAL });

    expect(res.status).toBe(200);
    expect(res.body.data.tenantId).toBeNull();
    expect(verifyAccessToken(res.body.data.accessToken).role).toBe('SUPER_ADMIN');
  });

  it('returns 400 when credential is missing or empty', async () => {
    const verifySpy = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');

    const missingRes = await postGoogle({});
    expect(missingRes.status).toBe(400);
    expect(missingRes.body.success).toBe(false);

    const emptyRes = await postGoogle({ credential: '   ' });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.success).toBe(false);

    expect(verifySpy).not.toHaveBeenCalled();
  });

  it('returns 401 for an invalid or expired Google token and never leaks it', async () => {
    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockRejectedValue(new Error(`bad token: ${TEST_CREDENTIAL}`));

    const res = await postGoogle({ credential: TEST_CREDENTIAL });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain(TEST_CREDENTIAL);
  });

  it('returns ACCOUNT_LINK_REQUIRED (409) without auto-linking or issuing tokens when email exists unlinked', async () => {
    mockValidGoogleVerify({ email: 'Existing@Example.com' });
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(null);
    const findEmailSpy = jest
      .spyOn(authRepository, 'findUserByEmail')
      .mockResolvedValue(buildLinkedUser({ googleId: undefined }));
    const updateSpy = jest.spyOn(authRepository, 'updateUserById');
    const saveRefreshSpy = jest.spyOn(authRepository, 'saveRefreshToken');

    const res = await postGoogle({ credential: TEST_CREDENTIAL });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('ACCOUNT_LINK_REQUIRED');
    expect(res.body.data).toEqual({
      code: 'ACCOUNT_LINK_REQUIRED',
      email: 'existing@example.com',
    });
    expect(res.body.data.accessToken).toBeUndefined();
    expect(res.body.data.refreshToken).toBeUndefined();
    expect(findEmailSpy).toHaveBeenCalledWith('existing@example.com');
    expect(updateSpy).not.toHaveBeenCalled();
    expect(saveRefreshSpy).not.toHaveBeenCalled();
  });

  it('returns REGISTRATION_REQUIRED (404) for a new Google user without creating any record or issuing tokens', async () => {
    mockValidGoogleVerify({
      email: 'NewUser@Example.com',
      name: 'New Google User',
      picture: 'https://lh3.googleusercontent.com/a/new-avatar',
    });
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(null);
    jest.spyOn(authRepository, 'findUserByEmail').mockResolvedValue(null);
    const createSpy = jest.spyOn(authRepository, 'create');
    const saveRefreshSpy = jest.spyOn(authRepository, 'saveRefreshToken');

    const res = await postGoogle({ credential: TEST_CREDENTIAL });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('REGISTRATION_REQUIRED');
    expect(res.body.data).toEqual({
      code: 'REGISTRATION_REQUIRED',
      profile: {
        email: 'newuser@example.com',
        name: 'New Google User',
        avatar: 'https://lh3.googleusercontent.com/a/new-avatar',
      },
    });
    expect(res.body.data.googleId).toBeUndefined();
    expect(res.body.data.accessToken).toBeUndefined();
    expect(res.body.data.refreshToken).toBeUndefined();
    expect(createSpy).not.toHaveBeenCalled();
    expect(saveRefreshSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['SUSPENDED account', { status: 'SUSPENDED' }],
    ['INACTIVE account', { status: 'INACTIVE' }],
    ['soft-deleted account', { isDeleted: true }],
    ['locked account', { lockUntil: new Date(Date.now() + 60 * 60 * 1000) }],
    [
      'inactive role',
      {
        role: {
          _id: '507f1f77bcf86cd799439021',
          code: 'TENANT_ADMIN',
          status: 'INACTIVE',
          isDeleted: false,
        },
      },
    ],
    ['missing role', { role: null }],
    [
      'deleted role',
      {
        role: {
          _id: '507f1f77bcf86cd799439021',
          code: 'TENANT_ADMIN',
          status: 'ACTIVE',
          isDeleted: true,
        },
      },
    ],
    ['non-SUPER_ADMIN missing tenant', { tenant: null }],
    [
      'suspended tenant',
      {
        tenant: {
          _id: '507f1f77bcf86cd799439031',
          status: 'SUSPENDED',
          isDeleted: false,
        },
      },
    ],
    [
      'inactive tenant',
      {
        tenant: {
          _id: '507f1f77bcf86cd799439031',
          status: 'INACTIVE',
          isDeleted: false,
        },
      },
    ],
    [
      'deleted tenant',
      {
        tenant: {
          _id: '507f1f77bcf86cd799439031',
          status: 'ACTIVE',
          isDeleted: true,
        },
      },
    ],
  ])('rejects login with 403 for %s without issuing tokens', async (_label, overrides) => {
    const blockedUser = buildLinkedUser(overrides);
    mockValidGoogleVerify();
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(blockedUser);
    const findEmailSpy = jest.spyOn(authRepository, 'findUserByEmail');
    const saveRefreshSpy = jest.spyOn(authRepository, 'saveRefreshToken');

    const res = await postGoogle({ credential: TEST_CREDENTIAL });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.data?.accessToken).toBeUndefined();
    expect(findEmailSpy).not.toHaveBeenCalled();
    expect(saveRefreshSpy).not.toHaveBeenCalled();
  });

  it('auto-unlocks an account whose lockUntil has expired', async () => {
    const user = buildLinkedUser({
      failedLoginAttempts: 5,
      lockUntil: new Date(Date.now() - 1000),
    });
    mockValidGoogleVerify();
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(user);
    jest.spyOn(authRepository, 'findUserById').mockResolvedValue(user);
    const unlockSpy = jest.spyOn(authRepository, 'unlockAccount').mockResolvedValue(user);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(user);
    jest.spyOn(authRepository, 'saveRefreshToken').mockResolvedValue(user);
    jest.spyOn(authRepository, 'updateLastLogin').mockResolvedValue(user);

    const res = await postGoogle({ credential: TEST_CREDENTIAL });

    expect(res.status).toBe(200);
    expect(unlockSpy).toHaveBeenCalledWith(user._id);
  });

  it('resolves unpopulated tenant ID via Tenant.findById and blocks inactive tenant', async () => {
    const user = buildLinkedUser({ tenant: '507f1f77bcf86cd799439031' });
    mockValidGoogleVerify();
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(user);
    const tenantSpy = jest.spyOn(Tenant, 'findById').mockResolvedValue({
      _id: '507f1f77bcf86cd799439031',
      status: 'SUSPENDED',
      isDeleted: false,
    });

    const res = await postGoogle({ credential: TEST_CREDENTIAL });

    expect(tenantSpy).toHaveBeenCalledWith('507f1f77bcf86cd799439031');
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('keeps existing email/password POST /api/v1/auth/login working and sanitized', async () => {
    const passwordHash = await hashPassword('Password@123');
    const user = buildLinkedUser({ password: passwordHash });
    jest.spyOn(authRepository, 'findByEmail').mockResolvedValue(user);
    jest.spyOn(authRepository, 'findUserById').mockResolvedValue(user);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(user);
    jest.spyOn(authRepository, 'saveRefreshToken').mockResolvedValue(user);
    jest.spyOn(authRepository, 'updateLastLogin').mockResolvedValue(user);

    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ email: user.email, password: 'Password@123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.refreshTokenHash).toBeUndefined();
    expect(res.body.data.user.googleId).toBeUndefined();
  });

  it('applies loginLimiter to POST /api/v1/auth/google and returns 429 after 10 attempts', async () => {
    const rateIp = '203.0.113.55';
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockRejectedValue(new Error('invalid'));

    for (let i = 0; i < 10; i += 1) {
      const attempt = await postGoogle({ credential: TEST_CREDENTIAL }, rateIp);
      expect(attempt.status).toBe(401);
    }

    const limited = await postGoogle({ credential: TEST_CREDENTIAL }, rateIp);
    expect(limited.status).toBe(429);
    expect(limited.body.success).toBe(false);
  });
});
