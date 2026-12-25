import { jest } from '@jest/globals';
import { OAuth2Client } from 'google-auth-library';
import { StatusCodes } from 'http-status-codes';

import env from '../../src/config/env.js';
import ApiError from '../../src/common/errors/ApiError.js';
import { verifyGoogleToken } from '../../src/common/utils/googleAuth.util.js';

const TEST_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
const FAKE_CREDENTIAL = 'header.payload.signature';

const buildValidPayload = (overrides = {}) => ({
  iss: 'https://accounts.google.com',
  aud: TEST_CLIENT_ID,
  exp: Math.floor(Date.now() / 1000) + 3600,
  iat: Math.floor(Date.now() / 1000),
  sub: 'google-user-123456',
  email: 'worker.admin@example.com',
  email_verified: true,
  name: 'Test Contractor',
  picture: 'https://lh3.googleusercontent.com/a/example-avatar',
  azp: TEST_CLIENT_ID,
  ...overrides,
});

const mockTicketWithPayload = (payload) => ({
  getPayload: jest.fn(() => payload),
});

describe('verifyGoogleToken', () => {
  let originalClientId;

  beforeEach(() => {
    originalClientId = env.GOOGLE_CLIENT_ID;
    env.GOOGLE_CLIENT_ID = TEST_CLIENT_ID;
  });

  afterEach(() => {
    env.GOOGLE_CLIENT_ID = originalClientId;
    jest.restoreAllMocks();
  });

  it('verifies credential with configured audience and returns normalized fields only', async () => {
    const payload = buildValidPayload();
    const verifySpy = jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue(mockTicketWithPayload(payload));

    const result = await verifyGoogleToken(`  ${FAKE_CREDENTIAL}  `);

    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(verifySpy).toHaveBeenCalledWith({
      idToken: FAKE_CREDENTIAL,
      audience: TEST_CLIENT_ID,
    });
    expect(result).toEqual({
      googleId: payload.sub,
      email: payload.email,
      name: payload.name,
      avatar: payload.picture,
      emailVerified: true,
    });
    expect(Object.keys(result).sort()).toEqual([
      'avatar',
      'email',
      'emailVerified',
      'googleId',
      'name',
    ]);
  });

  it('accepts accounts.google.com issuer without https scheme', async () => {
    const payload = buildValidPayload({ iss: 'accounts.google.com' });
    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue(mockTicketWithPayload(payload));

    const result = await verifyGoogleToken(FAKE_CREDENTIAL);

    expect(result.googleId).toBe(payload.sub);
    expect(result.emailVerified).toBe(true);
  });

  it.each([undefined, null, '', '   ', 12345, {}])(
    'throws 400 ApiError when credential is missing or invalid (%p)',
    async (badCredential) => {
      const verifySpy = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');

      await expect(verifyGoogleToken(badCredential)).rejects.toMatchObject({
        constructor: ApiError,
        statusCode: StatusCodes.BAD_REQUEST,
      });

      expect(verifySpy).not.toHaveBeenCalled();
    }
  );

  it.each([undefined, '', '   '])(
    'throws 500 ApiError when GOOGLE_CLIENT_ID is not configured (%p)',
    async (missingClientId) => {
      env.GOOGLE_CLIENT_ID = missingClientId;
      const verifySpy = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');

      await expect(verifyGoogleToken(FAKE_CREDENTIAL)).rejects.toMatchObject({
        constructor: ApiError,
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      });

      expect(verifySpy).not.toHaveBeenCalled();
    }
  );

  it('throws 401 ApiError when OAuth2Client.verifyIdToken rejects and never leaks token', async () => {
    const logSpies = [
      jest.spyOn(console, 'log').mockImplementation(() => {}),
      jest.spyOn(console, 'error').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
      jest.spyOn(console, 'info').mockImplementation(() => {}),
    ];

    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockRejectedValue(new Error(`Invalid token signature: ${FAKE_CREDENTIAL}`));

    let caughtError;
    try {
      await verifyGoogleToken(FAKE_CREDENTIAL);
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(ApiError);
    expect(caughtError.statusCode).toBe(StatusCodes.UNAUTHORIZED);
    expect(caughtError.message).not.toContain(FAKE_CREDENTIAL);
    for (const spy of logSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it('throws 401 ApiError when ticket payload is null or missing', async () => {
    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue(mockTicketWithPayload(null));

    await expect(verifyGoogleToken(FAKE_CREDENTIAL)).rejects.toMatchObject({
      statusCode: StatusCodes.UNAUTHORIZED,
    });
  });

  it('throws 401 ApiError when token issuer is invalid', async () => {
    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue(mockTicketWithPayload(buildValidPayload({ iss: 'https://evil.example' })));

    await expect(verifyGoogleToken(FAKE_CREDENTIAL)).rejects.toMatchObject({
      statusCode: StatusCodes.UNAUTHORIZED,
    });
  });

  it('throws 401 ApiError when token audience does not match GOOGLE_CLIENT_ID', async () => {
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue(
      mockTicketWithPayload(
        buildValidPayload({ aud: 'different-client-id.apps.googleusercontent.com' })
      )
    );

    await expect(verifyGoogleToken(FAKE_CREDENTIAL)).rejects.toMatchObject({
      statusCode: StatusCodes.UNAUTHORIZED,
    });
  });

  it('throws 401 ApiError when token is expired', async () => {
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue(
      mockTicketWithPayload(
        buildValidPayload({ exp: Math.floor(Date.now() / 1000) - 60 })
      )
    );

    await expect(verifyGoogleToken(FAKE_CREDENTIAL)).rejects.toMatchObject({
      statusCode: StatusCodes.UNAUTHORIZED,
    });
  });

  it.each([false, undefined, 'true'])(
    'throws 401 ApiError when email_verified is not strictly true (%p)',
    async (emailVerified) => {
      jest
        .spyOn(OAuth2Client.prototype, 'verifyIdToken')
        .mockResolvedValue(
          mockTicketWithPayload(buildValidPayload({ email_verified: emailVerified }))
        );

      await expect(verifyGoogleToken(FAKE_CREDENTIAL)).rejects.toMatchObject({
        statusCode: StatusCodes.UNAUTHORIZED,
      });
    }
  );

  it.each([undefined, null, '', '   '])(
    'throws 401 ApiError when sub identifier is missing (%p)',
    async (sub) => {
      jest
        .spyOn(OAuth2Client.prototype, 'verifyIdToken')
        .mockResolvedValue(mockTicketWithPayload(buildValidPayload({ sub })));

      await expect(verifyGoogleToken(FAKE_CREDENTIAL)).rejects.toMatchObject({
        statusCode: StatusCodes.UNAUTHORIZED,
      });
    }
  );

  it('throws 401 ApiError when email claim is missing', async () => {
    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue(mockTicketWithPayload(buildValidPayload({ email: '' })));

    await expect(verifyGoogleToken(FAKE_CREDENTIAL)).rejects.toMatchObject({
      statusCode: StatusCodes.UNAUTHORIZED,
    });
  });
});
