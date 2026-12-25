import { jest } from '@jest/globals';
import request from 'supertest';
import { OAuth2Client } from 'google-auth-library';
import mongoose from 'mongoose';

import env from '../../src/config/env.js';
import authRepository from '../../src/repositories/auth.repository.js';
import subscriptionService from '../../src/services/subscription.service.js';
import notificationService from '../../src/services/notification.service.js';
import notificationRepository from '../../src/repositories/notification.repository.js';
import tenantRepository from '../../src/repositories/tenant.repository.js';
import Tenant from '../../src/models/Tenant.js';
import User from '../../src/models/User.js';
import Role from '../../src/models/Role.js';
import { verifyAccessToken, verifyRefreshToken } from '../../src/common/utils/jwt.util.js';

const TEST_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
const TEST_CREDENTIAL = 'valid.google.register.token';

let app;
let ipCounter = 10;
const nextIp = () => `198.51.101.${ipCounter++}`;

const buildGooglePayload = (overrides = {}) => ({
  iss: 'https://accounts.google.com',
  aud: TEST_CLIENT_ID,
  exp: Math.floor(Date.now() / 1000) + 3600,
  iat: Math.floor(Date.now() / 1000),
  sub: 'google-new-sub-999',
  email: 'Anurag.Verified@Example.com',
  email_verified: true,
  name: 'Anurag Mishra',
  picture: 'https://lh3.googleusercontent.com/a/anurag',
  ...overrides,
});

const buildValidBody = (overrides = {}) => ({
  credential: TEST_CREDENTIAL,
  fullName: 'Anurag Mishra',
  mobileNumber: '9876543210',
  username: 'anurag123',
  password: 'Password@123',
  companyName: 'ABC Construction',
  address: 'Greater Noida',
  city: 'Greater Noida',
  state: 'Uttar Pradesh',
  pincode: '201310',
  billingCycle: 'YEARLY',
  ...overrides,
});

const buildTenantAdminRole = (overrides = {}) => ({
  _id: '507f1f77bcf86cd799439021',
  code: 'TENANT_ADMIN',
  name: 'Tenant Admin',
  status: 'ACTIVE',
  isDeleted: false,
  permissions: [{ _id: '507f1f77bcf86cd799439041', code: 'WORKER_READ' }],
  ...overrides,
});

const createMockSession = () => ({
  withTransaction: jest.fn(async (callback) => {
    await callback();
  }),
  endSession: jest.fn().mockResolvedValue(undefined),
});

const mockValidGoogleVerify = (payloadOverrides = {}) =>
  jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
    getPayload: () => buildGooglePayload(payloadOverrides),
  });

const postGoogleRegister = (body, ip = nextIp()) =>
  request(app)
    .post('/api/v1/auth/google/register')
    .set('X-Forwarded-For', ip)
    .send(body);

describe('POST /api/v1/auth/google/register', () => {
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

  const setupNoDuplicateChecks = (role = buildTenantAdminRole()) => {
    jest.spyOn(authRepository, 'findByGoogleId').mockResolvedValue(null);
    jest.spyOn(authRepository, 'findByEmail').mockResolvedValue(null);
    jest.spyOn(authRepository, 'findByMobileNumber').mockResolvedValue(null);
    jest.spyOn(authRepository, 'findByUsername').mockResolvedValue(null);
    jest.spyOn(authRepository, 'findRoleByCode').mockResolvedValue(role);
  };

  it('propagates session options in authRepository.create and updateUserById', async () => {
    const fakeSession = { id: 'session-1' };
    const userCreateSpy = jest.spyOn(User, 'create').mockResolvedValue([{ _id: 'u1' }]);
    const userUpdateSpy = jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({ _id: 'u1' });

    await authRepository.create([{ email: 'a@b.com' }], { session: fakeSession });
    expect(userCreateSpy).toHaveBeenCalledWith([{ email: 'a@b.com' }], { session: fakeSession });

    await authRepository.updateUserById('u1', { tenant: 't1' }, { session: fakeSession });
    expect(userUpdateSpy).toHaveBeenCalledWith(
      'u1',
      { tenant: 't1' },
      {
        returnDocument: 'after',
        runValidators: true,
        session: fakeSession,
      }
    );
  });

  it('creates user, tenant, tenant link, and trial subscription in one transaction and returns sanitized session payload', async () => {
    const role = buildTenantAdminRole({ permissions: [] });
    const session = createMockSession();
    const createdUserId = '507f1f77bcf86cd799439011';
    const createdTenantId = '507f1f77bcf86cd799439031';

    mockValidGoogleVerify();
    setupNoDuplicateChecks(role);

    const roleUpdateSpy = jest.spyOn(Role, 'findByIdAndUpdate');
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);

    const repoCreateSpy = jest.spyOn(authRepository, 'create').mockImplementation(async (docs) => [
      {
        _id: createdUserId,
        ...docs[0],
      },
    ]);
    const tenantCreateSpy = jest.spyOn(Tenant, 'create').mockImplementation(async (docs) => [
      {
        _id: createdTenantId,
        ...docs[0],
      },
    ]);
    const updateUserSpy = jest
      .spyOn(authRepository, 'updateUserById')
      .mockResolvedValue({ _id: createdUserId, tenant: createdTenantId });
    const trialSpy = jest
      .spyOn(subscriptionService, 'createTrialSubscription')
      .mockResolvedValue({ _id: 'sub1', status: 'TRIAL', billingCycle: 'YEARLY' });
    const notifySpy = jest
      .spyOn(subscriptionService, 'notifyTrialStarted')
      .mockResolvedValue(undefined);
    const saveRefreshSpy = jest
      .spyOn(authRepository, 'saveRefreshToken')
      .mockResolvedValue(undefined);
    const updateLastLoginSpy = jest
      .spyOn(authRepository, 'updateLastLogin')
      .mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'findById').mockResolvedValue({
      _id: createdUserId,
      fullName: 'Anurag Mishra',
      email: 'anurag.verified@example.com',
      mobileNumber: '9876543210',
      username: 'anurag123',
      password: '$2b$10$secret-password-hash',
      googleId: 'google-new-sub-999',
      refreshTokenHash: '$2b$10$secret-refresh-hash',
      passwordResetTokenHash: '$2b$10$secret-reset-hash',
      isEmailVerified: true,
      isMobileVerified: false,
      role,
      tenant: createdTenantId,
    });

    const res = await postGoogleRegister(buildValidBody());

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('User registered successfully.');
    expect(Object.keys(res.body.data).sort()).toEqual(['accessToken', 'refreshToken', 'user']);

    // Transaction & session propagation
    expect(session.withTransaction).toHaveBeenCalledTimes(1);
    expect(session.endSession).toHaveBeenCalledTimes(1);
    expect(repoCreateSpy).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          email: 'anurag.verified@example.com',
          googleId: 'google-new-sub-999',
          isEmailVerified: true,
          role: role._id,
          tenant: null,
        }),
      ],
      { session }
    );
    expect(repoCreateSpy.mock.calls[0][0][0].password).not.toBe('Password@123');
    expect(tenantCreateSpy).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          companyName: 'ABC Construction',
          email: 'anurag.verified@example.com',
          mobileNumber: '9876543210',
          owner: createdUserId,
          status: 'ACTIVE',
        }),
      ],
      { session }
    );
    expect(updateUserSpy).toHaveBeenCalledWith(
      createdUserId,
      { tenant: createdTenantId },
      { session }
    );
    expect(trialSpy).toHaveBeenCalledWith(createdTenantId, 'YEARLY', {
      session,
      skipNotification: true,
    });
    expect(notifySpy).toHaveBeenCalledTimes(1);
    expect(notifySpy).toHaveBeenCalledWith(createdTenantId, {
      _id: 'sub1',
      status: 'TRIAL',
      billingCycle: 'YEARLY',
    });
    expect(session.endSession.mock.invocationCallOrder[0]).toBeLessThan(
      notifySpy.mock.invocationCallOrder[0]
    );

    // Never modifies shared role during Google registration
    expect(roleUpdateSpy).not.toHaveBeenCalled();

    // JWT, refresh token hashing, lastLogin
    expect(verifyAccessToken(res.body.data.accessToken)).toMatchObject({
      userId: createdUserId,
      email: 'anurag.verified@example.com',
      role: 'TENANT_ADMIN',
      tenantId: createdTenantId,
    });
    expect(verifyRefreshToken(res.body.data.refreshToken)).toMatchObject({
      userId: createdUserId,
      role: 'TENANT_ADMIN',
      tenantId: createdTenantId,
    });
    expect(saveRefreshSpy).toHaveBeenCalledTimes(1);
    expect(saveRefreshSpy.mock.calls[0][1]).not.toBe(res.body.data.refreshToken);
    expect(updateLastLoginSpy).toHaveBeenCalledWith(createdUserId);

    // Sanitized user response
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.refreshTokenHash).toBeUndefined();
    expect(res.body.data.user.passwordResetTokenHash).toBeUndefined();
    expect(res.body.data.user.googleId).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(TEST_CREDENTIAL);
    expect(JSON.stringify(res.body)).not.toContain('Password@123');
  });

  it('rejects invalid Google credential with 401 and performs no writes', async () => {
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockRejectedValue(new Error('bad sig'));
    const startSessionSpy = jest.spyOn(mongoose, 'startSession');

    const res = await postGoogleRegister(buildValidBody());

    expect(res.status).toBe(401);
    expect(startSessionSpy).not.toHaveBeenCalled();
  });

  it('rejects expired Google credential with 401', async () => {
    mockValidGoogleVerify({ exp: Math.floor(Date.now() / 1000) - 300 });
    const res = await postGoogleRegister(buildValidBody());
    expect(res.status).toBe(401);
  });

  it('rejects unverified Google email with 401', async () => {
    mockValidGoogleVerify({ email_verified: false });
    const res = await postGoogleRegister(buildValidBody());
    expect(res.status).toBe(401);
  });

  it.each([
    ['googleId', 'findByGoogleId', 'This Google account is already linked'],
    ['email', 'findByEmail', 'Email already exists'],
    ['mobileNumber', 'findByMobileNumber', 'Mobile number already exists'],
    ['username', 'findByUsername', 'Username already exists'],
  ])('returns 409 for duplicate %s without starting a transaction', async (_field, repoMethod, msg) => {
    mockValidGoogleVerify();
    setupNoDuplicateChecks();
    jest.spyOn(authRepository, repoMethod).mockResolvedValue({ _id: 'existing-id' });
    const startSessionSpy = jest.spyOn(mongoose, 'startSession');

    const res = await postGoogleRegister(buildValidBody());

    expect(res.status).toBe(409);
    expect(res.body.message).toContain(msg);
    expect(startSessionSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['googleId', 'googleId'],
    ['email', 'email'],
    ['mobileNumber', 'mobileNumber'],
    ['username', 'username'],
  ])('maps concurrent MongoDB 11000 duplicate key error on %s to 409', async (field) => {
    mockValidGoogleVerify();
    setupNoDuplicateChecks();
    const session = createMockSession();
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);

    const dupError = new Error('E11000 duplicate key error');
    dupError.code = 11000;
    dupError.keyPattern = { [field]: 1 };
    jest.spyOn(authRepository, 'create').mockRejectedValue(dupError);

    const res = await postGoogleRegister(buildValidBody());

    expect(res.status).toBe(409);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['credential', { credential: undefined }],
    ['fullName', { fullName: undefined }],
    ['mobileNumber', { mobileNumber: undefined }],
    ['password', { password: undefined }],
    ['companyName', { companyName: undefined }],
  ])('returns 400 when required field %s is missing', async (_field, override) => {
    const body = buildValidBody(override);
    const res = await postGoogleRegister(body);
    expect(res.status).toBe(400);
  });

  it.each([
    ['email', { email: 'spoofed@evil.com' }],
    ['googleId', { googleId: 'spoofed-google-id' }],
    ['isEmailVerified', { isEmailVerified: true }],
    ['isMobileVerified', { isMobileVerified: true }],
    ['role', { role: 'SUPER_ADMIN' }],
    ['tenantId', { tenantId: '507f1f77bcf86cd799439099' }],
    ['tenant', { tenant: '507f1f77bcf86cd799439099' }],
    ['permissions', { permissions: ['ALL'] }],
    ['status', { status: 'ACTIVE' }],
  ])('rejects unexpected identity/privilege field %s with 400', async (_field, extra) => {
    const verifySpy = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');
    const res = await postGoogleRegister(buildValidBody(extra));

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it('aborts cleanly and issues no tokens when transaction fails during tenant update or trial subscription', async () => {
    mockValidGoogleVerify();
    setupNoDuplicateChecks();
    const session = createMockSession();
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);

    jest.spyOn(authRepository, 'create').mockResolvedValue([{ _id: 'u1', email: 'anurag.verified@example.com' }]);
    jest.spyOn(Tenant, 'create').mockResolvedValue([{ _id: 't1', companyName: 'ABC Construction' }]);
    jest.spyOn(authRepository, 'updateUserById').mockResolvedValue({ _id: 'u1', tenant: 't1' });
    jest
      .spyOn(subscriptionService, 'createTrialSubscription')
      .mockRejectedValue(new Error('Subscription plan missing'));
    const saveRefreshSpy = jest.spyOn(authRepository, 'saveRefreshToken');
    const updateLastLoginSpy = jest.spyOn(authRepository, 'updateLastLogin');
    const notifySpy = jest.spyOn(subscriptionService, 'notifyTrialStarted');

    const res = await postGoogleRegister(buildValidBody());

    expect(res.status).toBe(500);
    expect(session.endSession).toHaveBeenCalledTimes(1);
    expect(notifySpy).not.toHaveBeenCalled();
    expect(saveRefreshSpy).not.toHaveBeenCalled();
    expect(updateLastLoginSpy).not.toHaveBeenCalled();
    expect(res.body.data?.accessToken).toBeUndefined();
  });

  it('still returns 201 when post-commit trial welcome notification fails', async () => {
    const role = buildTenantAdminRole();
    const session = createMockSession();
    mockValidGoogleVerify();
    setupNoDuplicateChecks(role);
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    jest.spyOn(authRepository, 'create').mockResolvedValue([
      { _id: '507f1f77bcf86cd799439011', email: 'anurag.verified@example.com' },
    ]);
    jest.spyOn(Tenant, 'create').mockResolvedValue([
      { _id: '507f1f77bcf86cd799439031', companyName: 'ABC Construction' },
    ]);
    jest.spyOn(authRepository, 'updateUserById').mockResolvedValue({
      _id: '507f1f77bcf86cd799439011',
      tenant: '507f1f77bcf86cd799439031',
    });
    jest.spyOn(subscriptionService, 'createTrialSubscription').mockResolvedValue({
      _id: 'sub1',
      status: 'TRIAL',
      trialEndDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      plan: { name: 'Contractor Pro' },
    });
    jest
      .spyOn(subscriptionService, 'notifyTrialStarted')
      .mockRejectedValue(new Error('Notification service down'));
    jest.spyOn(authRepository, 'saveRefreshToken').mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'updateLastLogin').mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'findById').mockResolvedValue({
      _id: '507f1f77bcf86cd799439011',
      email: 'anurag.verified@example.com',
      role,
      tenant: '507f1f77bcf86cd799439031',
    });

    const res = await postGoogleRegister(buildValidBody());

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
  });

  it('prevents duplicate TRIAL_STARTED notifications on retries and ignores failures', async () => {
    const tenantId = '507f1f77bcf86cd799439031';
    const ownerId = '507f1f77bcf86cd799439011';
    jest.spyOn(tenantRepository, 'findById').mockResolvedValue({
      _id: tenantId,
      owner: { _id: ownerId },
    });
    const findDupSpy = jest
      .spyOn(notificationRepository, 'findDuplicate')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ _id: 'notif-1', eventType: 'TRIAL_STARTED' });
    const createNotifSpy = jest
      .spyOn(notificationRepository, 'create')
      .mockResolvedValue({ _id: 'notif-1', eventType: 'TRIAL_STARTED' });

    const subscription = {
      status: 'TRIAL',
      plan: { name: 'Contractor Pro' },
      trialEndDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    };

    await subscriptionService.notifyTrialStarted(tenantId, subscription);
    await subscriptionService.notifyTrialStarted(tenantId, subscription);

    expect(findDupSpy).toHaveBeenCalledTimes(2);
    expect(findDupSpy).toHaveBeenCalledWith('SUBSCRIPTION', 'TRIAL_STARTED', ownerId, tenantId);
    expect(createNotifSpy).toHaveBeenCalledTimes(1);

    // Must not throw if notification repository fails
    jest
      .spyOn(notificationService, 'createSubscriptionNotification')
      .mockRejectedValueOnce(new Error('DB write error'));
    await expect(
      subscriptionService.notifyTrialStarted(tenantId, subscription)
    ).resolves.toBeUndefined();
  });

  it('allows Google login immediately after registration using the newly linked user', async () => {
    const role = buildTenantAdminRole();
    const session = createMockSession();
    const createdUserId = '507f1f77bcf86cd799439055';
    const createdTenantId = '507f1f77bcf86cd799439066';
    const tenantDoc = { _id: createdTenantId, companyName: 'ABC Construction', status: 'ACTIVE', isDeleted: false };
    let storedUser = null;

    mockValidGoogleVerify();
    jest.spyOn(authRepository, 'findByGoogleId').mockImplementation(async (gid) =>
      storedUser && storedUser.googleId === gid ? { ...storedUser, tenant: tenantDoc, role } : null
    );
    jest.spyOn(authRepository, 'findByEmail').mockResolvedValue(null);
    jest.spyOn(authRepository, 'findByMobileNumber').mockResolvedValue(null);
    jest.spyOn(authRepository, 'findByUsername').mockResolvedValue(null);
    jest.spyOn(authRepository, 'findRoleByCode').mockResolvedValue(role);
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);

    jest.spyOn(authRepository, 'create').mockImplementation(async (docs) => {
      storedUser = { _id: createdUserId, ...docs[0], status: 'ACTIVE', isDeleted: false };
      return [storedUser];
    });
    jest.spyOn(Tenant, 'create').mockResolvedValue([tenantDoc]);
    jest.spyOn(authRepository, 'updateUserById').mockImplementation(async (_id, update) => {
      storedUser = { ...storedUser, ...update };
      return storedUser;
    });
    jest.spyOn(subscriptionService, 'createTrialSubscription').mockResolvedValue({ _id: 'sub1', status: 'TRIAL' });
    jest.spyOn(authRepository, 'saveRefreshToken').mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'updateLastLogin').mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'resetFailedLoginAttempts').mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'findById').mockImplementation(async () => ({ ...storedUser, role }));
    jest.spyOn(authRepository, 'findUserById').mockImplementation(async () => ({ ...storedUser, role }));

    const regRes = await postGoogleRegister(buildValidBody());
    expect(regRes.status).toBe(201);

    const loginRes = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', nextIp())
      .send({ credential: TEST_CREDENTIAL });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.accessToken).toBeDefined();
    expect(loginRes.body.data.tenantId).toBe(createdTenantId);
    expect(loginRes.body.data.user.googleId).toBeUndefined();
  });

  it('keeps standard email/password POST /api/v1/auth/register working without setting googleId', async () => {
    const role = buildTenantAdminRole();
    const session = createMockSession();
    setupNoDuplicateChecks(role);
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    const repoCreateSpy = jest.spyOn(authRepository, 'create').mockImplementation(async (docs) => [
      { _id: '507f1f77bcf86cd799439077', ...docs[0] },
    ]);
    jest.spyOn(Tenant, 'create').mockResolvedValue([
      { _id: '507f1f77bcf86cd799439088', companyName: 'Classic Co', status: 'ACTIVE' },
    ]);
    jest.spyOn(authRepository, 'updateUserById').mockResolvedValue({ _id: '507f1f77bcf86cd799439077' });
    jest.spyOn(subscriptionService, 'createTrialSubscription').mockResolvedValue({ _id: 'sub2', status: 'TRIAL' });
    jest.spyOn(authRepository, 'saveRefreshToken').mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'updateLastLogin').mockResolvedValue(undefined);
    jest.spyOn(authRepository, 'findById').mockResolvedValue({
      _id: '507f1f77bcf86cd799439077',
      email: 'classic@example.com',
      password: '$2b$10$secret',
      refreshTokenHash: '$2b$10$secret-refresh',
      role,
    });

    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Forwarded-For', nextIp())
      .send({
        fullName: 'Classic User',
        email: 'classic@example.com',
        mobileNumber: '9876543211',
        password: 'Password@123',
        companyName: 'Classic Co',
        billingCycle: 'MONTHLY',
      });

    expect(res.status).toBe(201);
    expect(repoCreateSpy.mock.calls[0][0][0].googleId).toBeUndefined();
    expect(repoCreateSpy.mock.calls[0][0][0].isEmailVerified).toBeUndefined();
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.refreshTokenHash).toBeUndefined();
  });

  it('applies registerLimiter to POST /api/v1/auth/google/register and returns 429 on 6th attempt', async () => {
    const rateIp = '203.0.113.88';
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockRejectedValue(new Error('invalid'));

    for (let i = 0; i < 5; i += 1) {
      const attempt = await postGoogleRegister(buildValidBody(), rateIp);
      expect(attempt.status).toBe(401);
    }

    const limited = await postGoogleRegister(buildValidBody(), rateIp);
    expect(limited.status).toBe(429);
    expect(limited.body.success).toBe(false);
  });
});
