import { jest } from '@jest/globals';
import request from 'supertest';

import env from '../../src/config/env.js';
import authRepository from '../../src/repositories/auth.repository.js';
import authService from '../../src/services/auth.service.js';
import User from '../../src/models/User.js';
import { generateAccessToken } from '../../src/common/utils/jwt.util.js';

let app;

const buildUser = (overrides = {}) => ({
  _id: '507f1f77bcf86cd799439011',
  fullName: 'Owner Name',
  email: 'owner@example.com',
  mobileNumber: '9876543210',
  username: 'owner_admin',
  status: 'ACTIVE',
  isDeleted: false,
  isEmailVerified: false,
  isMobileVerified: false,
  role: {
    _id: '507f1f77bcf86cd799439021',
    code: 'TENANT_ADMIN',
    name: 'Tenant Admin',
    status: 'ACTIVE',
    isDeleted: false,
    permissions: [{ code: 'WORKER_READ' }],
  },
  tenant: '507f1f77bcf86cd799439031',
  ...overrides,
});

const makeToken = (user) =>
  generateAccessToken({
    userId: user._id,
    email: user.email,
    role: user.role.code,
    tenantId: user.tenant,
  });

describe('GET /api/v1/auth/profile - googleLinked exposure', () => {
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

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses a dedicated profile query in authRepository.findUserProfileById selecting +googleId only', async () => {
    const populateSpy = jest.fn().mockResolvedValue({ _id: 'user-1' });
    const selectSpy = jest.fn().mockReturnValue({ populate: populateSpy });
    const findOneSpy = jest.spyOn(User, 'findOne').mockReturnValue({ select: selectSpy });

    await authRepository.findUserProfileById('user-1');

    expect(findOneSpy).toHaveBeenCalledWith({
      _id: 'user-1',
      isDeleted: false,
    });
    expect(selectSpy).toHaveBeenCalledWith('+googleId');
    expect(populateSpy).toHaveBeenCalledWith({
      path: 'role',
      populate: {
        path: 'permissions',
      },
    });
  });

  it('returns googleLinked: false for unlinked users and omits sensitive fields', async () => {
    const middlewareUser = buildUser({
      refreshTokenHash: '$2b$10$hashedrefreshtoken',
    });
    const profileDoc = {
      ...buildUser({
        password: '$2b$10$hashedpassword',
        refreshTokenHash: '$2b$10$hashedrefreshtoken',
        passwordResetTokenHash: '$2b$10$hashedresettoken',
      }),
      toObject() {
        return { ...this };
      },
    };

    jest.spyOn(authRepository, 'findUserById').mockResolvedValue(middlewareUser);
    const profileRepoSpy = jest
      .spyOn(authRepository, 'findUserProfileById')
      .mockResolvedValue(profileDoc);

    const res = await request(app)
      .get('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${makeToken(middlewareUser)}`);

    expect(res.status).toBe(200);
    expect(profileRepoSpy).toHaveBeenCalledWith(middlewareUser._id);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      _id: middlewareUser._id,
      fullName: 'Owner Name',
      email: 'owner@example.com',
      mobileNumber: '9876543210',
      username: 'owner_admin',
      status: 'ACTIVE',
      googleLinked: false,
    });
    expect(res.body.data.googleId).toBeUndefined();
    expect(res.body.data.password).toBeUndefined();
    expect(res.body.data.refreshTokenHash).toBeUndefined();
    expect(res.body.data.passwordResetTokenHash).toBeUndefined();
  });

  it('returns googleLinked: true for linked users without exposing googleId or hashes', async () => {
    const middlewareUser = buildUser();
    const profileDoc = {
      ...buildUser({
        googleId: 'secret-google-sub-987654321',
        isEmailVerified: true,
        password: '$2b$10$hashedpassword',
        refreshTokenHash: '$2b$10$hashedrefreshtoken',
        passwordResetTokenHash: '$2b$10$hashedresettoken',
      }),
      toObject() {
        return { ...this };
      },
    };

    jest.spyOn(authRepository, 'findUserById').mockResolvedValue(middlewareUser);
    jest.spyOn(authRepository, 'findUserProfileById').mockResolvedValue(profileDoc);

    const res = await request(app)
      .get('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${makeToken(middlewareUser)}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      _id: middlewareUser._id,
      fullName: 'Owner Name',
      email: 'owner@example.com',
      isEmailVerified: true,
      googleLinked: true,
    });
    expect(res.body.data.googleId).toBeUndefined();
    expect(res.body.data.password).toBeUndefined();
    expect(res.body.data.refreshTokenHash).toBeUndefined();
    expect(res.body.data.passwordResetTokenHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('secret-google-sub-987654321');
    expect(JSON.stringify(res.body)).not.toContain('$2b$10$');
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/auth/profile');
    expect(res.status).toBe(401);
  });

  it('preserves user and role authorization checks in authService.getProfile', async () => {
    const findProfileSpy = jest.spyOn(authRepository, 'findUserProfileById');

    findProfileSpy.mockResolvedValueOnce(null);
    await expect(authService.getProfile('missing-id')).rejects.toMatchObject({
      statusCode: 404,
    });

    findProfileSpy.mockResolvedValueOnce(buildUser({ status: 'SUSPENDED' }));
    await expect(authService.getProfile('user-1')).rejects.toMatchObject({
      statusCode: 403,
    });

    findProfileSpy.mockResolvedValueOnce(buildUser({ role: null }));
    await expect(authService.getProfile('user-1')).rejects.toMatchObject({
      statusCode: 403,
    });

    findProfileSpy.mockResolvedValueOnce(
      buildUser({
        role: {
          _id: 'role-1',
          code: 'TENANT_ADMIN',
          status: 'INACTIVE',
        },
      })
    );
    await expect(authService.getProfile('user-1')).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});
