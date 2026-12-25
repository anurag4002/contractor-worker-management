import { OAuth2Client } from 'google-auth-library';
import { StatusCodes } from 'http-status-codes';

import env from '../../config/env.js';
import ApiError from '../errors/ApiError.js';

const VALID_GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

let cachedClientId = null;
let cachedClient = null;

const getOAuth2Client = (clientId) => {
  if (!cachedClient || cachedClientId !== clientId) {
    cachedClient = new OAuth2Client(clientId);
    cachedClientId = clientId;
  }

  return cachedClient;
};

/**
 * Verify a Google ID token and return normalized user profile claims.
 * Never accepts unverified or merely decoded JWTs and never logs tokens.
 *
 * @param {string} credential - Google ID token returned by Google Sign-In
 * @returns {Promise<{
 *   googleId: string,
 *   email: string,
 *   name: string | undefined,
 *   avatar: string | undefined,
 *   emailVerified: boolean,
 * }>}
 */
export const verifyGoogleToken = async (credential) => {
  const normalizedCredential = typeof credential === 'string' ? credential.trim() : '';

  if (!normalizedCredential) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Google credential is required.');
  }

  const clientId = typeof env.GOOGLE_CLIENT_ID === 'string' ? env.GOOGLE_CLIENT_ID.trim() : '';

  if (!clientId) {
    throw new ApiError(
      StatusCodes.INTERNAL_SERVER_ERROR,
      'Google authentication is not configured on the server.'
    );
  }

  const client = getOAuth2Client(clientId);

  let ticket;
  try {
    ticket = await client.verifyIdToken({
      idToken: normalizedCredential,
      audience: clientId,
    });
  } catch {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid or expired Google credential.');
  }

  const payload = ticket?.getPayload();

  if (!payload || typeof payload !== 'object') {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid Google credential payload.');
  }

  if (payload.iss !== undefined && !VALID_GOOGLE_ISSUERS.includes(payload.iss)) {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid Google credential issuer.');
  }

  if (payload.aud !== undefined && payload.aud !== clientId) {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid Google credential audience.');
  }

  if (
    payload.exp !== undefined &&
    (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now())
  ) {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Google credential has expired.');
  }

  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Google account identifier is missing.');
  }

  if (payload.email_verified !== true) {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Google email address is not verified.');
  }

  if (typeof payload.email !== 'string' || !payload.email.trim()) {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Google email address is missing.');
  }

  return {
    googleId: payload.sub,
    email: payload.email,
    name: payload.name,
    avatar: payload.picture,
    emailVerified: payload.email_verified,
  };
};

export default verifyGoogleToken;
