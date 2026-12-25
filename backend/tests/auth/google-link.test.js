import { jest } from '@jest/globals';
import request from 'supertest';
import { OAuth2Client } from 'google-auth-library';

import env from '../../src/config/env.js';
import authRepository from '../../src/repositories/auth.repository.js';
import Tenant from '../../src/models/Tenant.js';
import User from '../../src/models/User.js';
import { hashPassword } from '../../src/common/utils/password.util.js';
import { generateAccessToken } from '../../src/common/utils/jwt.util.js';
import AUTH_CONSTANTS from '../../src/common/constants/auth.constants.js';

const TEST_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
const TEST_CREDENTIAL = 'valid.google.link.token';
const TEST_PASSWORD = 'CurrentPassword@123';

let app;
let ipCounter = 10;
const nextIp = () => `198.51.102.${ipCounter++}`;

const buildGooglePayload = (overrides = {}) => ({
  iss: 'https://accounts.google.com',
  aud: TEST_CLIENT_ID,
  exp: Math.floor(Date.now() / 1000) + 3600,
  iat: Math.floor(Date.now() / 1000),
  sub: 'google-link-sub-12345',
  email: 'Owner@Example.com',
  email_verified: true,
  name: 'Owner Name',
  ...overrides,
});

const buildAuthUser = (passwordHash, overrides = {}) => ({
  _id: '507f1f77bcf86cd799439011',
  fullName: 'Owner Name',
  email: 'owner@example.com',
  mobileNumber: '9876543210',
  password: passwordHash,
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

const makeToken = (user) =>
  generateAccessToken({
    userId: user._id,
    email: user.email,
    role: user.role.code,
    tenantId: user.tenant?._id || user.tenant || null,
  });

const postLink = (body, token, ip = nextIp()) => {
  const req = request(app)
    .post('/api/v1/auth/google/link')
    .set('X-Forwarded-For', ip);
  if (token) {
    req.set('Authorization', `Bearer ${token}`);
  }
  return req.send(body);
};

describe('POST /api/v1/auth/google/link', () => {
  let originalClientId;
  let originalJwtSecret;
  let originalRefreshSecret;
  let passwordHash;

  beforeAll(async () => {
    originalJwtSecret = env.JWT_SECRET;
    originalRefreshSecret = env.JWT_REFRESH_SECRET;
    env.JWT_SECRET = env.JWT_SECRET || 'test-access-secret-key-1234567890';
    env.JWT_REFRESH_SECRET = env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-1234567890';
    passwordHash = await hashPassword(TEST_PASSWORD);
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

  const mockAuthMiddlewareUser = (user) =>
    jest.spyOn(authRepository, 'findUserById').mockResolvedValue(user);

  it('links a verified Google account atomically, preserves existing data, and creates no session/user/tenant', async () => {
    const user = buildAuthUser(passwordHash);
    const token = makeToken(user);

    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(user);
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(null);
    mockValidGoogleVerify();

    const atomicLinkSpy = jest
      .spyOn(authRepository, 'linkGoogleIdAtomically')
      .mockResolvedValue({ ...user, googleId: 'google-link-sub-12345' });
    const createUserSpy = jest.spyOn(authRepository, 'create');
    const createTenantSpy = jest.spyOn(Tenant, 'create');
    const saveRefreshSpy = jest.spyOn(authRepository, 'saveRefreshToken');
    const updateLastLoginSpy = jest.spyOn(authRepository, 'updateLastLogin');

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      message: 'Google account linked successfully.',
      data: { googleLinked: true },
    });
    expect(res.body.data.accessToken).toBeUndefined();
    expect(res.body.data.refreshToken).toBeUndefined();
    expect(atomicLinkSpy).toHaveBeenCalledWith(
      user._id,
      'google-link-sub-12345',
      {
        email: 'owner@example.com',
        passwordHash: user.password,
        tenantId: user.tenant._id,
        roleId: user.role._id,
      }
    );
    expect(createUserSpy).not.toHaveBeenCalled();
    expect(createTenantSpy).not.toHaveBeenCalled();
    expect(saveRefreshSpy).not.toHaveBeenCalled();
    expect(updateLastLoginSpy).not.toHaveBeenCalled();
    expect(JSON.stringify(res.body)).not.toContain(TEST_CREDENTIAL);
    expect(JSON.stringify(res.body)).not.toContain(TEST_PASSWORD);
    expect(JSON.stringify(res.body)).not.toContain(user.password);
  });

  it('builds a hardened atomic conditional filter in authRepository.linkGoogleIdAtomically', async () => {
    const updateSpy = jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue({ _id: 'u1' });
    const now = new Date('2026-12-26T00:00:00.000Z');

    await authRepository.linkGoogleIdAtomically('u1', 'gid-123', {
      email: 'owner@example.com',
      passwordHash: '$2b$10$verified-hash',
      tenantId: 'tenant-abc',
      roleId: 'role-xyz',
      now,
    });

    expect(updateSpy).toHaveBeenCalledWith(
      {
        _id: 'u1',
        email: 'owner@example.com',
        password: '$2b$10$verified-hash',
        tenant: 'tenant-abc',
        role: 'role-xyz',
        status: 'ACTIVE',
        isDeleted: false,
        $and: [
          {
            $or: [{ googleId: { $exists: false } }, { googleId: null }],
          },
          {
            $or: [
              { lockUntil: { $exists: false } },
              { lockUntil: null },
              { lockUntil: { $lte: now } },
            ],
          },
        ],
      },
      {
        $set: {
          googleId: 'gid-123',
          isEmailVerified: true,
        },
      },
      {
        returnDocument: 'after',
        runValidators: true,
      }
    );
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      null
    );
    expect(res.status).toBe(401);
  });

  it('rejects missing fields and unexpected userId/role/tenantId/email fields with 400', async () => {
    const user = buildAuthUser(passwordHash);
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);

    const missingCred = await postLink({ currentPassword: TEST_PASSWORD }, token);
    expect(missingCred.status).toBe(400);

    const missingPass = await postLink({ credential: TEST_CREDENTIAL }, token);
    expect(missingPass.status).toBe(400);

    const extraUserId = await postLink(
      {
        credential: TEST_CREDENTIAL,
        currentPassword: TEST_PASSWORD,
        userId: '507f1f77bcf86cd799439099',
      },
      token
    );
    expect(extraUserId.status).toBe(400);

    const extraEmail = await postLink(
      {
        credential: TEST_CREDENTIAL,
        currentPassword: TEST_PASSWORD,
        email: 'spoof@evil.com',
      },
      token
    );
    expect(extraEmail.status).toBe(400);
  });

  it('rejects incorrect password with 401 and increments failed login attempts', async () => {
    const user = buildAuthUser(passwordHash);
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    const incSpy = jest
      .spyOn(authRepository, 'incrementFailedLoginAttempts')
      .mockResolvedValue({ ...user, failedLoginAttempts: 1 });
    const verifySpy = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: 'WrongPassword@1' },
      token
    );

    expect(res.status).toBe(401);
    expect(incSpy).toHaveBeenCalledWith(user._id);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it('locks the account with 403 when incorrect password reaches max failed attempts', async () => {
    const user = buildAuthUser(passwordHash, {
      failedLoginAttempts: AUTH_CONSTANTS.MAX_LOGIN_ATTEMPTS - 1,
    });
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    jest
      .spyOn(authRepository, 'incrementFailedLoginAttempts')
      .mockResolvedValue({ ...user, failedLoginAttempts: AUTH_CONSTANTS.MAX_LOGIN_ATTEMPTS });
    const lockSpy = jest.spyOn(authRepository, 'lockAccount').mockResolvedValue(user);

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: 'WrongPassword@1' },
      token
    );

    expect(res.status).toBe(403);
    expect(lockSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid or expired Google credential with 401', async () => {
    const user = buildAuthUser(passwordHash);
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(user);
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockRejectedValue(new Error('expired'));

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );

    expect(res.status).toBe(401);
    expect(JSON.stringify(res.body)).not.toContain(TEST_CREDENTIAL);
  });

  it('rejects Google email mismatch with 403 and does not update user', async () => {
    const user = buildAuthUser(passwordHash);
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(user);
    mockValidGoogleVerify({ email: 'other@example.com' });
    const linkSpy = jest.spyOn(authRepository, 'linkGoogleIdAtomically');

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );

    expect(res.status).toBe(403);
    expect(linkSpy).not.toHaveBeenCalled();
  });

  it('rejects duplicate Google ID already linked to another user with 409', async () => {
    const user = buildAuthUser(passwordHash);
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(user);
    mockValidGoogleVerify();
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue({
      _id: '507f1f77bcf86cd799439099',
      googleId: 'google-link-sub-12345',
    });
    const linkSpy = jest.spyOn(authRepository, 'linkGoogleIdAtomically');

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );

    expect(res.status).toBe(409);
    expect(linkSpy).not.toHaveBeenCalled();
  });

  it('prevents replacing an existing linked Google account with 409', async () => {
    const user = buildAuthUser(passwordHash, { googleId: 'existing-google-sub' });
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(user);
    const verifySpy = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );

    expect(res.status).toBe(409);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it('handles concurrent linking attempts safely (null atomic result and 11000 duplicate key)', async () => {
    const user = buildAuthUser(passwordHash);
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(user);
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(null);
    mockValidGoogleVerify();

    jest.spyOn(authRepository, 'linkGoogleIdAtomically').mockResolvedValueOnce(null);
    const raceNull = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );
    expect(raceNull.status).toBe(409);
    expect(raceNull.body.message).toMatch(/account details changed/i);

    const dupErr = new Error('E11000');
    dupErr.code = 11000;
    jest.spyOn(authRepository, 'linkGoogleIdAtomically').mockRejectedValueOnce(dupErr);
    const raceDup = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );
    expect(raceDup.status).toBe(409);
    expect(raceDup.body.message).toMatch(/already linked to another user/i);
  });

  it.each([
    ['email changed during verification', { email: 'changed@example.com' }],
    ['password changed during verification', { password: '$2b$10$different-hash' }],
    ['tenant changed during verification', { tenant: '507f1f77bcf86cd799439099' }],
    ['role changed during verification', { role: '507f1f77bcf86cd799439088' }],
    ['account locked during verification', { lockUntil: new Date(Date.now() + 60 * 60 * 1000) }],
    ['account suspended during verification', { status: 'SUSPENDED' }],
    ['account soft-deleted during verification', { isDeleted: true }],
    ['another Google ID linked during verification', { googleId: 'other-google-sub' }],
  ])('rejects linking with 409 when %s', async (_label, mutation) => {
    const initialUser = buildAuthUser(passwordHash);
    const dbRecord = {
      _id: initialUser._id,
      email: initialUser.email,
      password: initialUser.password,
      tenant: initialUser.tenant._id,
      role: initialUser.role._id,
      status: initialUser.status,
      isDeleted: false,
      lockUntil: null,
      googleId: undefined,
    };

    const token = makeToken(initialUser);
    mockAuthMiddlewareUser(initialUser);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(initialUser);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(initialUser);
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(null);

    // Mutate the underlying DB record during Google token verification (TOCTOU race)
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockImplementation(async () => {
      Object.assign(dbRecord, mutation);
      return { getPayload: () => buildGooglePayload() };
    });

    // Simulate MongoDB evaluating the real atomic filter from linkGoogleIdAtomically
    const updateSpy = jest
      .spyOn(User, 'findOneAndUpdate')
      .mockClear()
      .mockImplementation(async (filter, update) => {
      const noGoogleId = !('googleId' in dbRecord) || dbRecord.googleId === undefined || dbRecord.googleId === null;
      const now = filter.$and[1].$or[2].lockUntil.$lte;
      const notLocked = !dbRecord.lockUntil || dbRecord.lockUntil.getTime() <= now.getTime();
      const matches =
        dbRecord._id === filter._id &&
        dbRecord.email === filter.email &&
        dbRecord.password === filter.password &&
        dbRecord.tenant === filter.tenant &&
        dbRecord.role === filter.role &&
        dbRecord.status === filter.status &&
        dbRecord.isDeleted === filter.isDeleted &&
        noGoogleId &&
        notLocked;

      if (!matches) {
        return null;
      }

      Object.assign(dbRecord, update.$set);
      return { ...dbRecord };
    });

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );

    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(
      'Your account details changed during verification. Please sign in again and retry linking your Google account.'
    );
    expect(JSON.stringify(res.body)).not.toContain(initialUser.password);
    expect(JSON.stringify(res.body)).not.toContain(TEST_CREDENTIAL);
    expect(dbRecord.googleId).not.toBe('google-link-sub-12345');
  });

  it.each([
    ['suspended account', { status: 'SUSPENDED' }],
    ['deleted account', { isDeleted: true }],
    ['locked account', { lockUntil: new Date(Date.now() + 60 * 60 * 1000) }],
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
    ['missing tenant for non-SUPER_ADMIN', { tenant: null }],
  ])('rejects %s with 403', async (_label, overrides) => {
    const activeMiddlewareUser = buildAuthUser(passwordHash);
    const restrictedUser = buildAuthUser(passwordHash, overrides);
    const token = makeToken(activeMiddlewareUser);
    mockAuthMiddlewareUser(activeMiddlewareUser);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(restrictedUser);

    const res = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );

    expect(res.status).toBe(403);
  });

  it('supports Google login after successful linking and keeps password login working', async () => {
    let storedUser = buildAuthUser(passwordHash);
    const token = makeToken(storedUser);
    mockValidGoogleVerify();

    jest.spyOn(authRepository, 'findUserById').mockImplementation(async () => storedUser);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockImplementation(async () => storedUser);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(storedUser);
    jest.spyOn(authRepository, 'findByGoogleId').mockImplementation(async (gid) =>
      storedUser.googleId === gid ? storedUser : null
    );
    jest.spyOn(authRepository, 'linkGoogleIdAtomically').mockImplementation(async (_id, gid) => {
      storedUser = { ...storedUser, googleId: gid, isEmailVerified: true };
      return storedUser;
    });
    jest.spyOn(authRepository, 'findByEmail').mockImplementation(async () => storedUser);
    jest.spyOn(authRepository, 'saveRefreshToken').mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'updateLastLogin').mockResolvedValue(undefined);

    const linkRes = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: TEST_PASSWORD },
      token
    );
    expect(linkRes.status).toBe(200);

    const googleLoginRes = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', nextIp())
      .send({ credential: TEST_CREDENTIAL });
    expect(googleLoginRes.status).toBe(200);
    expect(googleLoginRes.body.data.accessToken).toBeDefined();

    const pwLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ email: storedUser.email, password: TEST_PASSWORD });
    expect(pwLoginRes.status).toBe(200);
    expect(pwLoginRes.body.data.accessToken).toBeDefined();
  });

  it('applies loginLimiter to POST /api/v1/auth/google/link and returns 429 on 11th attempt', async () => {
    const rateIp = '203.0.113.99';
    const user = buildAuthUser(passwordHash);
    const token = makeToken(user);
    mockAuthMiddlewareUser(user);
    jest.spyOn(authRepository, 'findUserForGoogleLink').mockResolvedValue(user);
    jest
      .spyOn(authRepository, 'incrementFailedLoginAttempts')
      .mockResolvedValue({ ...user, failedLoginAttempts: 1 });

    for (let i = 0; i < 10; i += 1) {
      const attempt = await postLink(
        { credential: TEST_CREDENTIAL, currentPassword: 'WrongPassword@1' },
        token,
        rateIp
      );
      expect(attempt.status).toBe(401);
    }

    const limited = await postLink(
      { credential: TEST_CREDENTIAL, currentPassword: 'WrongPassword@1' },
      token,
      rateIp
    );
    expect(limited.status).toBe(429);
  });
});
