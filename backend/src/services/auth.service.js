import { StatusCodes } from 'http-status-codes';

import authRepository from '../repositories/auth.repository.js';
import Tenant from '../models/Tenant.js';
import User from '../models/User.js';
import Role from '../models/Role.js';
import ApiError from '../common/errors/ApiError.js';
import mongoose from 'mongoose';

import logger from '../common/logger/logger.js';

import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from '../common/utils/jwt.util.js';

import {
  comparePassword,
  hashPassword,
} from '../common/utils/password.util.js';

import { verifyGoogleToken } from '../common/utils/googleAuth.util.js';

import { v4 as uuidv4 } from 'uuid';

import { generateRandomToken } from '../common/utils/token.util.js';

import AUTH_CONSTANTS from '../common/constants/auth.constants.js';

import AUTH_MESSAGES from '../common/constants/auth.messages.js';

import subscriptionService from '../services/subscription.service.js';
import emailService from './email.service.js';
import { buildPasswordResetEmailTemplate } from '../templates/passwordReset.template.js';

const PASSWORD_RESET_WEBHOOK_TIMEOUT_MS = 5000;
const FORGOT_PASSWORD_MIN_RESPONSE_MS = 250;

class AuthService {
  /**
   * Register User
   * - Always registers a new TENANT_ADMIN (contractor account)
   * - SUPER_ADMIN must be created via seeder only
   */
  async register(registerData) {
    const {
      fullName,
      email,
      mobileNumber,
      username,
      password,
      companyName,
      address,
      city,
      district,
      state,
      pincode,
      billingCycle,
    } = registerData;

    if (!companyName) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        'Company name is required for contractor registration.'
      );
    }

    return this._registerTenantAdmin({
      fullName,
      email,
      mobileNumber,
      username,
      password,
      companyName,
      address,
      city,
      district,
      state,
      pincode,
      billingCycle,
    });
  }

  /**
   * Register first SUPER_ADMIN (platform-level, no tenant)
   */
  async _registerSuperAdmin({ fullName, email, mobileNumber, password }, superAdminRole) {
    const existingEmail = await authRepository.findByEmail(email);
    if (existingEmail) {
      throw new ApiError(StatusCodes.CONFLICT, 'Email already exists.');
    }

    const existingMobile = await authRepository.findByMobileNumber(mobileNumber);
    if (existingMobile) {
      throw new ApiError(StatusCodes.CONFLICT, 'Mobile number already exists.');
    }

    const hashedPassword = await hashPassword(password);

    try {
      const createdUser = await authRepository.create({
        fullName,
        email,
        mobileNumber,
        password: hashedPassword,
        role: superAdminRole._id,
        tenant: null,
      });

      const user = await authRepository.findById(createdUser._id);

      return {
        user,
        accessToken: null,
        refreshToken: null,
      };
    } catch (error) {
      if (error.code === 11000) {
        throw new ApiError(StatusCodes.CONFLICT, 'Email, mobile number, or username already exists.');
      }
      throw error;
    }
  }

  /**
   * Register TENANT_ADMIN using verified Google identity.
   * Email and googleId are strictly sourced from the verified Google ID token.
   */
  async googleRegister(registerData) {
    const {
      credential,
      fullName,
      mobileNumber,
      username,
      password,
      companyName,
      address,
      city,
      district,
      state,
      pincode,
      billingCycle,
    } = registerData;

    const googleUser = await verifyGoogleToken(credential);
    const verifiedEmail = googleUser.email.trim().toLowerCase();

    return this._registerTenantAdmin(
      {
        fullName,
        email: verifiedEmail,
        mobileNumber,
        username,
        password,
        companyName,
        address,
        city,
        district,
        state,
        pincode,
        billingCycle,
      },
      {
        googleId: googleUser.googleId,
        isEmailVerified: true,
        allowRoleRepair: false,
      }
    );
  }

  /**
   * Map MongoDB duplicate key errors to controlled 409 ApiError responses
   */
  _mapRegistrationDuplicateError(error) {
    const keyField = error?.keyPattern
      ? Object.keys(error.keyPattern)[0]
      : error?.keyValue
        ? Object.keys(error.keyValue)[0]
        : null;

    if (keyField === 'googleId') {
      return new ApiError(
        StatusCodes.CONFLICT,
        'This Google account is already linked to another account.'
      );
    }

    if (keyField === 'email') {
      return new ApiError(StatusCodes.CONFLICT, 'Email already exists.');
    }

    if (keyField === 'mobileNumber') {
      return new ApiError(StatusCodes.CONFLICT, 'Mobile number already exists.');
    }

    if (keyField === 'username') {
      return new ApiError(StatusCodes.CONFLICT, 'Username already exists.');
    }

    return new ApiError(
      StatusCodes.CONFLICT,
      'Email, mobile number, username, or Google account already exists.'
    );
  }

  /**
   * Register TENANT_ADMIN (creates new tenant + tenant admin user + trial subscription atomically)
   */
  async _registerTenantAdmin(
    {
      fullName,
      email,
      mobileNumber,
      username,
      password,
      companyName,
      address,
      city,
      district,
      state,
      pincode,
      billingCycle,
    },
    internalOptions = {}
  ) {
    const {
      googleId = undefined,
      isEmailVerified = false,
      allowRoleRepair = true,
    } = internalOptions;

    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : email;
    const normalizedUsername =
      typeof username === 'string' && username.trim() !== ''
        ? username.trim().toLowerCase()
        : undefined;

    logger.info('[REGISTER] Starting tenant admin registration', {
      email: normalizedEmail,
      username: normalizedUsername,
      companyName,
      districtProvided: district !== undefined && district !== null && district !== '',
      isGoogleRegistration: Boolean(googleId),
    });

    if (!companyName) {
      throw new ApiError(StatusCodes.BAD_REQUEST, 'Company name is required for tenant registration.');
    }

    if (googleId) {
      const existingGoogleUser = await authRepository.findByGoogleId(googleId);
      if (existingGoogleUser) {
        throw new ApiError(
          StatusCodes.CONFLICT,
          'This Google account is already linked to another account.'
        );
      }
    }

    const existingEmail = await authRepository.findByEmail(normalizedEmail);
    if (existingEmail) {
      logger.warn('[REGISTER] Duplicate email', { email: normalizedEmail });
      throw new ApiError(StatusCodes.CONFLICT, 'Email already exists.');
    }

    const existingMobile = await authRepository.findByMobileNumber(mobileNumber);
    if (existingMobile) {
      logger.warn('[REGISTER] Duplicate mobile', { mobileNumber });
      throw new ApiError(StatusCodes.CONFLICT, 'Mobile number already exists.');
    }

    if (normalizedUsername) {
      const existingUsername = await authRepository.findByUsername(normalizedUsername);
      if (existingUsername) {
        logger.warn('[REGISTER] Duplicate username', { username: normalizedUsername });
        throw new ApiError(StatusCodes.CONFLICT, 'Username already exists.');
      }
    }

    const tenantAdminRole = await authRepository.findRoleByCode('TENANT_ADMIN');
    if (!tenantAdminRole) {
      logger.error('[REGISTER] TENANT_ADMIN role not found');
      throw new ApiError(
        StatusCodes.NOT_FOUND,
        'TENANT_ADMIN role not found. Please run role seeder.'
      );
    }

    if (
      allowRoleRepair &&
      (!tenantAdminRole.permissions ||
        tenantAdminRole.permissions.length === 0)
    ) {
      const allPermissions = await authRepository.findAllPermissions();
      const permissionIds = allPermissions.map(
        (permission) => permission._id
      );

      await Role.findByIdAndUpdate(tenantAdminRole._id, {
        permissions: permissionIds,
      });

      tenantAdminRole.permissions = allPermissions;
    }

    const hashedPassword = await hashPassword(password);

    const normalizedCycle = billingCycle?.toUpperCase();
    const validCycle = normalizedCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';

    const session = await mongoose.startSession();
    let tenantDoc;
    let createdUserDoc;
    let createdSubscription;

    try {
      await session.withTransaction(async () => {
        const userDocument = {
          fullName,
          email: normalizedEmail,
          mobileNumber,
          ...(normalizedUsername ? { username: normalizedUsername } : {}),
          password: hashedPassword,
          role: tenantAdminRole._id,
          tenant: null,
          ...(googleId ? { googleId, isEmailVerified: isEmailVerified === true } : {}),
        };

        const createdUsers = await authRepository.create([userDocument], { session });
        createdUserDoc = Array.isArray(createdUsers) ? createdUsers[0] : createdUsers;

        logger.info('[REGISTER] User created', {
          userId: createdUserDoc._id,
          email: createdUserDoc.email,
        });

        const createdTenants = await Tenant.create([{
          companyName,
          email: normalizedEmail,
          mobileNumber,
          address: address || null,
          city: city || null,
          district: district || null,
          state: state || null,
          pincode: pincode || null,
          status: 'ACTIVE',
          owner: createdUserDoc._id,
        }], { session });
        tenantDoc = Array.isArray(createdTenants) ? createdTenants[0] : createdTenants;

        logger.info('[REGISTER] Tenant created', {
          tenantId: tenantDoc._id,
          companyName: tenantDoc.companyName,
        });

        await authRepository.updateUserById(
          createdUserDoc._id,
          { tenant: tenantDoc._id },
          { session }
        );

        logger.info('[REGISTER] User updated with tenant', {
          userId: createdUserDoc._id,
          tenantId: tenantDoc._id,
        });

        logger.info('[REGISTER] Creating trial subscription', {
          tenantId: tenantDoc._id,
          billingCycle: validCycle,
        });

        createdSubscription = await subscriptionService.createTrialSubscription(
          tenantDoc._id,
          validCycle,
          { session, skipNotification: true }
        );

        logger.info('[REGISTER] Trial subscription created');
      });
    } catch (error) {
      logger.error('[REGISTER] Transaction failed', {
        errorName: error.name,
        errorMessage: error.message,
        errorCode: error.code,
        statusCode: error.statusCode,
      });

      if (error.code === 11000) {
        throw this._mapRegistrationDuplicateError(error);
      }

      throw error;
    } finally {
      await session.endSession();
    }

    try {
      await subscriptionService.notifyTrialStarted(
        tenantDoc._id,
        createdSubscription
      );
    } catch (error) {
      logger.error('[REGISTER] Post-commit trial notification failed', {
        errorName: error.name,
        errorMessage: error.message,
        tenantId: tenantDoc._id,
      });
    }

    const payload = {
      userId: createdUserDoc._id,
      email: createdUserDoc.email,
      role: tenantAdminRole.code,
      tenantId: tenantDoc._id,
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    const hashedRefreshToken = await hashPassword(refreshToken);
    await authRepository.saveRefreshToken(createdUserDoc._id, hashedRefreshToken);
    await authRepository.updateLastLogin(createdUserDoc._id);

    const user = await authRepository.findById(createdUserDoc._id);

    return {
      user: this._sanitizeUser(user),
      accessToken,
      refreshToken,
    };
  }

  /**
   * Strip sensitive fields before returning user data to clients
   */
  _sanitizeUser(user) {
    if (!user) {
      return user;
    }

    const plainUser =
      typeof user.toObject === 'function' ? user.toObject() : { ...user };

    delete plainUser.password;
    delete plainUser.refreshTokenHash;
    delete plainUser.passwordResetTokenHash;
    delete plainUser.googleId;

    return plainUser;
  }

  /**
   * Shared account, role, and lock checks for login flows
   */
  async _validateUserForLogin(user) {
    if (user.isDeleted) {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.LOGIN.ACCOUNT_INACTIVE
      );
    }

    if (user.status !== 'ACTIVE') {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.LOGIN.ACCOUNT_INACTIVE
      );
    }

    if (!user.role || user.role.isDeleted) {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.ROLE.NOT_FOUND
      );
    }

    if (user.role.status !== 'ACTIVE') {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.ROLE.INACTIVE
      );
    }

    if (user.lockUntil) {
      if (user.lockUntil.getTime() <= Date.now()) {
        await authRepository.unlockAccount(user._id);

        user.failedLoginAttempts = 0;
        user.lockUntil = null;
      } else {
        throw new ApiError(
          StatusCodes.FORBIDDEN,
          AUTH_MESSAGES.LOGIN.ACCOUNT_LOCKED
        );
      }
    }
  }

  /**
   * Validate tenant access and status for non-SUPER_ADMIN accounts
   */
  async _validateTenantAccess(user) {
    if (user.role?.code === 'SUPER_ADMIN') {
      return;
    }

    if (!user.tenant) {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.GOOGLE.TENANT_REQUIRED
      );
    }

    const tenantDoc =
      typeof user.tenant === 'object' && user.tenant.status !== undefined
        ? user.tenant
        : await Tenant.findById(user.tenant._id || user.tenant);

    if (!tenantDoc || tenantDoc.isDeleted) {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.GOOGLE.TENANT_NOT_FOUND
      );
    }

    if (tenantDoc.status !== 'ACTIVE') {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.GOOGLE.TENANT_INACTIVE
      );
    }
  }

  /**
   * Issue JWT tokens, persist hashed refresh token, update last login,
   * and return sanitized user session payload
   */
  async _issueLoginTokens(user) {
    const tenantId = user.tenant ? user.tenant._id || user.tenant : null;

    const payload = {
      userId: user._id,
      email: user.email,
      role: user.role.code,
      tenantId,
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    const hashedRefreshToken = await hashPassword(refreshToken);

    await authRepository.saveRefreshToken(
      user._id,
      hashedRefreshToken
    );

    await authRepository.updateLastLogin(user._id);

    const loggedInUser = await authRepository.findUserById(user._id);

    return {
      user: this._sanitizeUser(loggedInUser),
      accessToken,
      refreshToken,
      tenantId,
    };
  }

  /**
   * Login User
   */
  async login(loginData) {
    const { email, password } = loginData;

    // Find user by email
    const user =
      await authRepository.findByEmail(email);

    if (!user) {
      throw new ApiError(
        StatusCodes.UNAUTHORIZED,
        AUTH_MESSAGES.LOGIN.INVALID_CREDENTIALS
      );
    }

    await this._validateUserForLogin(user);

    // Compare password
    const isPasswordMatched =
      await comparePassword(
        password,
        user.password
      );

    if (!isPasswordMatched) {
      // Increment failed login attempts
      const updatedUser =
        await authRepository.incrementFailedLoginAttempts(
          user._id
        );

      // Lock account if maximum attempts reached
      if (
        updatedUser.failedLoginAttempts >=
        AUTH_CONSTANTS.MAX_LOGIN_ATTEMPTS
      ) {
        const lockUntil = new Date(
          Date.now() +
            AUTH_CONSTANTS.ACCOUNT_LOCK_DURATION
        );

        await authRepository.lockAccount(
          user._id,
          lockUntil
        );

        throw new ApiError(
          StatusCodes.FORBIDDEN,
          AUTH_MESSAGES.LOGIN.ACCOUNT_LOCKED
        );
      }

      throw new ApiError(
        StatusCodes.UNAUTHORIZED,
        AUTH_MESSAGES.LOGIN.INVALID_CREDENTIALS
      );
    }

    // Password is correct
    await authRepository.resetFailedLoginAttempts(
      user._id
    );

    return await this._issueLoginTokens(user);
  }

  /**
   * Login User via verified Google ID token
   * Never automatically links accounts by email or creates incomplete users.
   */
  async googleLogin(credential) {
    const googleUser = await verifyGoogleToken(credential);

    const linkedUser = await authRepository.findByGoogleId(
      googleUser.googleId
    );

    if (linkedUser) {
      await this._validateUserForLogin(linkedUser);
      await this._validateTenantAccess(linkedUser);

      await authRepository.resetFailedLoginAttempts(linkedUser._id);

      const session = await this._issueLoginTokens(linkedUser);

      return {
        outcome: 'AUTHENTICATED',
        ...session,
      };
    }

    const normalizedEmail = googleUser.email.trim().toLowerCase();
    const existingEmailUser =
      await authRepository.findUserByEmail(normalizedEmail);

    if (existingEmailUser) {
      return {
        outcome: 'ACCOUNT_LINK_REQUIRED',
        statusCode: StatusCodes.CONFLICT,
        message: AUTH_MESSAGES.GOOGLE.ACCOUNT_LINK_REQUIRED,
        data: {
          code: 'ACCOUNT_LINK_REQUIRED',
          email: normalizedEmail,
        },
      };
    }

    return {
      outcome: 'REGISTRATION_REQUIRED',
      statusCode: StatusCodes.NOT_FOUND,
      message: AUTH_MESSAGES.GOOGLE.REGISTRATION_REQUIRED,
      data: {
        code: 'REGISTRATION_REQUIRED',
        profile: {
          email: normalizedEmail,
          name: googleUser.name,
          avatar: googleUser.avatar,
        },
      },
    };
  }

  /**
   * Link a verified Google account to the authenticated user.
   * Requires current password verification, exact email match, active account/role/tenant,
   * and an atomic conditional update preventing replacement or duplicate linking.
   */
  async linkGoogleAccount(userId, credential, currentPassword) {
    if (!userId) {
      throw new ApiError(StatusCodes.UNAUTHORIZED, AUTH_MESSAGES.UNAUTHORIZED);
    }

    const user = await authRepository.findUserForGoogleLink(userId);
    if (!user) {
      throw new ApiError(StatusCodes.UNAUTHORIZED, AUTH_MESSAGES.UNAUTHORIZED);
    }

    await this._validateUserForLogin(user);
    await this._validateTenantAccess(user);

    const isPasswordMatched = await comparePassword(
      currentPassword,
      user.password
    );

    if (!isPasswordMatched) {
      const updatedUser = await authRepository.incrementFailedLoginAttempts(
        user._id
      );

      if (
        updatedUser.failedLoginAttempts >=
        AUTH_CONSTANTS.MAX_LOGIN_ATTEMPTS
      ) {
        const lockUntil = new Date(
          Date.now() + AUTH_CONSTANTS.ACCOUNT_LOCK_DURATION
        );

        await authRepository.lockAccount(user._id, lockUntil);

        throw new ApiError(
          StatusCodes.FORBIDDEN,
          AUTH_MESSAGES.LOGIN.ACCOUNT_LOCKED
        );
      }

      throw new ApiError(
        StatusCodes.UNAUTHORIZED,
        AUTH_MESSAGES.GOOGLE.INVALID_PASSWORD
      );
    }

    await authRepository.resetFailedLoginAttempts(user._id);

    if (user.googleId) {
      throw new ApiError(
        StatusCodes.CONFLICT,
        AUTH_MESSAGES.GOOGLE.ALREADY_LINKED
      );
    }

    const googleUser = await verifyGoogleToken(credential);

    const normalizedUserEmail =
      typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
    const normalizedGoogleEmail =
      typeof googleUser.email === 'string'
        ? googleUser.email.trim().toLowerCase()
        : '';

    if (!normalizedUserEmail || normalizedGoogleEmail !== normalizedUserEmail) {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.GOOGLE.EMAIL_MISMATCH
      );
    }

    const existingGoogleUser = await authRepository.findByGoogleId(
      googleUser.googleId
    );
    if (existingGoogleUser) {
      throw new ApiError(
        StatusCodes.CONFLICT,
        AUTH_MESSAGES.GOOGLE.ALREADY_LINKED_TO_OTHER
      );
    }

    const expectedTenantId = user.tenant ? user.tenant._id || user.tenant : null;
    const expectedRoleId = user.role ? user.role._id || user.role : null;

    if (!expectedRoleId || !user.password) {
      throw new ApiError(
        StatusCodes.CONFLICT,
        AUTH_MESSAGES.GOOGLE.LINK_STATE_CHANGED
      );
    }

    let linkedUser;
    try {
      linkedUser = await authRepository.linkGoogleIdAtomically(
        user._id,
        googleUser.googleId,
        {
          email: normalizedUserEmail,
          passwordHash: user.password,
          tenantId: expectedTenantId,
          roleId: expectedRoleId,
        }
      );
    } catch (error) {
      if (error?.code === 11000) {
        throw new ApiError(
          StatusCodes.CONFLICT,
          AUTH_MESSAGES.GOOGLE.ALREADY_LINKED_TO_OTHER
        );
      }
      throw error;
    }

    if (!linkedUser) {
      throw new ApiError(
        StatusCodes.CONFLICT,
        AUTH_MESSAGES.GOOGLE.LINK_STATE_CHANGED
      );
    }

    return {
      googleLinked: true,
    };
  }

  /**
   * Logout User
   */
  async logout(userId) {
    // Find User
    const user =
      await authRepository.findUserById(
        userId
      );

    if (!user) {
      throw new ApiError(
        StatusCodes.NOT_FOUND,
        AUTH_MESSAGES.USER.NOT_FOUND
      );
    }

    // Remove Refresh Token
    await authRepository.removeRefreshToken(
      userId
    );

    return {
      message: AUTH_MESSAGES.LOGOUT.SUCCESS,
    };
  }

  /**
   * Refresh Access Token
   */
  async refreshToken(refreshToken) {
      // Check token
    if (!refreshToken) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        AUTH_MESSAGES.TOKEN.REFRESH_REQUIRED
      );
    }

    // Verify Refresh Token
    const decoded =
      verifyRefreshToken(refreshToken);

    // Find User
    const user =
      await authRepository.findUserById(
        decoded.userId
      );

    if (!user) {
      throw new ApiError(
        StatusCodes.NOT_FOUND,
        AUTH_MESSAGES.USER.NOT_FOUND
      );
    }

    // Compare Refresh Token
    const isTokenValid =
      await comparePassword(
        refreshToken,
        user.refreshTokenHash
      );

    if (!isTokenValid) {
      throw new ApiError(
        StatusCodes.UNAUTHORIZED,
        AUTH_MESSAGES.TOKEN.INVALID
      );
    }

    // JWT Payload
    const tenantId = user.tenant ? user.tenant._id || user.tenant : null;

    const payload = {
      userId: user._id,
      email: user.email,
      role: user.role.code,
      tenantId,
    };

    // Generate New Tokens
    const newAccessToken =
      generateAccessToken(payload);

    const newRefreshToken =
      generateRefreshToken(payload);

    // Hash Refresh Token
    const hashedRefreshToken =
      await hashPassword(newRefreshToken);

    // Save New Refresh Token
    await authRepository.saveRefreshToken(
      user._id,
      hashedRefreshToken
    );

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }

  _isLoopbackHostname(hostname) {
    const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return (
      normalized === 'localhost' ||
      normalized === '0.0.0.0' ||
      normalized === '::1' ||
      normalized.startsWith('127.') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.endsWith('.localhost')
    );
  }

  _validateTrustedHttpUrl(
    rawUrl,
    {
      requireHttps = false,
      rejectLoopback = false,
      allowSearch = false,
      returnOriginOnly = true,
    } = {}
  ) {
    if (typeof rawUrl !== 'string') {
      return null;
    }

    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return null;
    }

    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }

    if (parsed.username || parsed.password || parsed.hash) {
      return null;
    }

    if (!allowSearch && parsed.search) {
      return null;
    }

    const allowedProtocols = requireHttps ? ['https:'] : ['http:', 'https:'];
    if (!allowedProtocols.includes(parsed.protocol) || !parsed.hostname) {
      return null;
    }

    if (rejectLoopback && this._isLoopbackHostname(parsed.hostname)) {
      return null;
    }

    return returnOriginOnly ? parsed.origin : parsed.toString();
  }

  _resolveTrustedFrontendUrl() {
    const isProduction = process.env.NODE_ENV === 'production';
    const configuredUrl =
      (typeof process.env.FRONTEND_URL === 'string' &&
        process.env.FRONTEND_URL.trim()) ||
      (typeof process.env.CLIENT_URL === 'string' &&
        process.env.CLIENT_URL.trim()) ||
      '';

    if (!configuredUrl) {
      if (isProduction) {
        return null;
      }
      return 'http://localhost:5173';
    }

    return this._validateTrustedHttpUrl(configuredUrl, {
      requireHttps: isProduction,
      rejectLoopback: isProduction,
    });
  }

  _resolvePasswordResetWebhookUrl() {
    const isProduction = process.env.NODE_ENV === 'production';
    const rawWebhookUrl =
      typeof process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL === 'string'
        ? process.env.PASSWORD_RESET_EMAIL_WEBHOOK_URL.trim()
        : '';

    if (!rawWebhookUrl) {
      return { configured: false, url: null };
    }

    const validatedUrl = this._validateTrustedHttpUrl(rawWebhookUrl, {
      requireHttps: isProduction,
      rejectLoopback: isProduction,
      allowSearch: false,
      returnOriginOnly: false,
    });

    return { configured: true, url: validatedUrl };
  }

  async _padResponseTiming(
    startedAt,
    minDurationMs = FORGOT_PASSWORD_MIN_RESPONSE_MS
  ) {
    const elapsed = Date.now() - startedAt;
    const remaining = minDurationMs - elapsed;
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }
  }

  async _safeClearPasswordResetTokenById(userId, tokenId) {
    try {
      await authRepository.clearPasswordResetTokenById(userId, tokenId);
    } catch {
      logger.error(
        '[FORGOT_PASSWORD] Failed to clean up password reset token after delivery failure.'
      );
    }
  }

  /**
   * Forgot Password
   */
  async forgotPassword(email) {
    const startedAt = Date.now();
    const genericMessage =
      'If an account exists with this email, a password reset link has been sent.';

    const brevoConfig = emailService.getBrevoConfigurationStatus();
    let deliveryProvider;
    let webhookUrl = null;

    if (brevoConfig.status === 'configured') {
      deliveryProvider = 'brevo';
    } else if (brevoConfig.status === 'invalid') {
      logger.error(
        '[FORGOT_PASSWORD] Brevo email configuration is incomplete or invalid.'
      );
      return {
        message: genericMessage,
      };
    } else {
      const webhookConfig = this._resolvePasswordResetWebhookUrl();
      if (!webhookConfig.configured) {
        logger.error(
          '[FORGOT_PASSWORD] Password reset email delivery is not configured.'
        );
        return {
          message: genericMessage,
        };
      }

      if (!webhookConfig.url) {
        logger.error(
          '[FORGOT_PASSWORD] Password reset email delivery configuration is invalid.'
        );
        throw new ApiError(
          StatusCodes.INTERNAL_SERVER_ERROR,
          'Password reset service is not configured.'
        );
      }

      deliveryProvider = 'webhook';
      webhookUrl = webhookConfig.url;
    }

    const frontendBaseUrl = this._resolveTrustedFrontendUrl();
    if (!frontendBaseUrl) {
      logger.error(
        '[FORGOT_PASSWORD] Frontend URL for password reset is missing or untrusted.'
      );
      throw new ApiError(
        StatusCodes.INTERNAL_SERVER_ERROR,
        'Password reset service is not configured.'
      );
    }

    const normalizedEmail =
      typeof email === 'string' ? email.trim().toLowerCase() : '';

    // Find User
    const user = normalizedEmail
      ? await authRepository.findUserByEmail(normalizedEmail)
      : null;

    /**
     * Never reveal whether account exists; perform equivalent hashing work
     * and enforce minimum response duration to minimize timing differences.
     */
    if (!user) {
      await hashPassword(generateRandomToken(32));
      await this._padResponseTiming(startedAt);
      return {
        message: genericMessage,
      };
    }

    // Generate Token ID
    const tokenId = uuidv4();

    // Generate Secret
    const secret =
      generateRandomToken(32);

    // Hash Secret
    const hashedSecret =
      await hashPassword(secret);

    // Token Expiry
    const expiresAt = new Date(
      Date.now() +
        AUTH_CONSTANTS.PASSWORD_RESET_TOKEN_EXPIRY
    );

    // Save Reset Token
    await authRepository.savePasswordResetToken(
      user._id,
      tokenId,
      hashedSecret,
      expiresAt
    );

    /**
     * Final Token
     * tokenId.secret
     */
    const resetToken =
      `${tokenId}.${secret}`;

    const resetUrl = new URL(
      '/reset-password',
      frontendBaseUrl
    );

    resetUrl.searchParams.set(
      'token',
      resetToken
    );

    const resetLink =
      resetUrl.toString();

    const expiryMinutes =
      AUTH_CONSTANTS.PASSWORD_RESET_TOKEN_EXPIRY /
      (60 * 1000);

    const recipientName =
      user.fullName ||
      user.username ||
      'there';

    if (deliveryProvider === 'brevo') {
      try {
        await emailService.sendPasswordResetEmail({
          to: user.email,
          userName: recipientName,
          resetLink,
          expiryMinutes,
        });
      } catch (error) {
        await this._safeClearPasswordResetTokenById(
          user._id,
          tokenId
        );
        logger.error(
          '[FORGOT_PASSWORD] Brevo password reset email delivery failed.',
          {
            code: error?.code || 'BREVO_DELIVERY_FAILED',
            statusCode: error?.statusCode ?? null,
            timedOut: Boolean(error?.timedOut),
          }
        );
      }

      await this._padResponseTiming(startedAt);

      return {
        message: genericMessage,
      };
    }

    const { subject, htmlContent, textContent } =
      buildPasswordResetEmailTemplate({
        userName: recipientName,
        resetLink,
        expiryMinutes,
      });

    const emailPayload = {
      to: user.email,
      subject,
      text: textContent,
      html: htmlContent,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      PASSWORD_RESET_WEBHOOK_TIMEOUT_MS
    );

    try {
      const emailResponse = await fetch(
        webhookUrl,
        {
          method: 'POST',
          redirect: 'error',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            ...(process.env.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN && {
              Authorization: `Bearer ${process.env.PASSWORD_RESET_EMAIL_WEBHOOK_TOKEN}`,
            }),
          },
          body: JSON.stringify(emailPayload),
        }
      );

      if (!emailResponse?.ok) {
        await this._safeClearPasswordResetTokenById(
          user._id,
          tokenId
        );
        logger.error(
          '[FORGOT_PASSWORD] Password reset email delivery failed.',
          {
            statusCode: emailResponse?.status ?? null,
          }
        );
      }
    } catch (error) {
      await this._safeClearPasswordResetTokenById(
        user._id,
        tokenId
      );
      logger.error(
        '[FORGOT_PASSWORD] Password reset email delivery request failed.',
        {
          errorName: error?.name || 'Error',
          timedOut: error?.name === 'AbortError',
        }
      );
    } finally {
      clearTimeout(timeoutId);
    }

    await this._padResponseTiming(startedAt);

    return {
      message: genericMessage,
    };
  }

  /**
   * Parse and verify a password reset token without consuming it.
   * Returns { user, tokenId } when valid or throws 400 ApiError when invalid/expired.
   */
  async _verifyPasswordResetToken(resetToken, { clearIfExpired = false } = {}) {
    const normalizedResetToken =
      typeof resetToken === 'string'
        ? resetToken.trim()
        : '';

    if (!normalizedResetToken) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        AUTH_MESSAGES.TOKEN.INVALID
      );
    }

    const tokenParts =
      normalizedResetToken.split('.');

    if (
      tokenParts.length !== 2 ||
      !tokenParts[0] ||
      !tokenParts[1]
    ) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        AUTH_MESSAGES.TOKEN.INVALID
      );
    }

    const [tokenId, secret] = tokenParts;

    const user =
      await authRepository.findUserByPasswordResetTokenId(
        tokenId
      );

    if (
      !user ||
      !user.passwordResetTokenHash ||
      !user.passwordResetTokenExpires
    ) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        AUTH_MESSAGES.TOKEN.INVALID
      );
    }

    const expiresAtMs = new Date(
      user.passwordResetTokenExpires
    ).getTime();

    if (
      Number.isNaN(expiresAtMs) ||
      expiresAtMs <= Date.now()
    ) {
      if (clearIfExpired) {
        await authRepository.clearPasswordResetTokenById(
          user._id,
          tokenId
        );
      }

      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        AUTH_MESSAGES.TOKEN.EXPIRED
      );
    }

    const isValidToken =
      await comparePassword(
        secret,
        user.passwordResetTokenHash
      );

    if (!isValidToken) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        AUTH_MESSAGES.TOKEN.INVALID
      );
    }

    return { user, tokenId };
  }

  /**
   * Validate Reset Token without consuming it or exposing sensitive user/token fields.
   */
  async validateResetToken(resetToken) {
    await this._verifyPasswordResetToken(resetToken, { clearIfExpired: false });

    return {
      valid: true,
    };
  }

/**
 * Reset Password
 */
async resetPassword(resetToken, newPassword) {
  const { user, tokenId } =
    await this._verifyPasswordResetToken(resetToken, { clearIfExpired: true });

  const hashedPassword =
    await hashPassword(newPassword);

  const updatedUser =
    await authRepository.consumePasswordResetTokenAndUpdatePassword(
      user._id,
      tokenId,
      hashedPassword
    );

  if (!updatedUser) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      AUTH_MESSAGES.TOKEN.INVALID
    );
  }

  return {
    message:
      AUTH_MESSAGES.PASSWORD.RESET_SUCCESS,
  };
}

/**
 * Change Password
 */
async changePassword(
  userId,
  oldPassword,
  newPassword
) {
    // Find User
  const user =
    await authRepository.findUserByIdWithPassword(
      userId
    );

  if (!user) {
    throw new ApiError(
      StatusCodes.NOT_FOUND,
      AUTH_MESSAGES.USER.NOT_FOUND
    );
  }

  // Verify Old Password
  const isOldPasswordValid =
    await comparePassword(
      oldPassword,
      user.password
    );

  if (!isOldPasswordValid) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      AUTH_MESSAGES.PASSWORD.INVALID
    );
  }

  // Prevent Same Password
  const isSamePassword =
    await comparePassword(
      newPassword,
      user.password
    );

  if (isSamePassword) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      AUTH_MESSAGES.PASSWORD.SAME_AS_OLD
    );
  }

  // Hash New Password
  const hashedPassword =
    await hashPassword(newPassword);

  // Update Password
  await authRepository.updatePasswordAndClearRefreshToken(
    userId,
    hashedPassword
  );

  return {
    message:
      AUTH_MESSAGES.PASSWORD.CHANGED,
  };
}

/**
 * Get User Profile
 */
  async getProfile(userId) {
    // Find User via dedicated profile query
    const user =
      await authRepository.findUserProfileById(
        userId
      );

    if (!user) {
      throw new ApiError(
        StatusCodes.NOT_FOUND,
        AUTH_MESSAGES.USER.NOT_FOUND
      );
    }

    // Check User Status
    if (user.status !== 'ACTIVE') {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.LOGIN.ACCOUNT_INACTIVE
      );
    }

    // Check Role
    if (!user.role) {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.ROLE.NOT_FOUND
      );
    }

    if (user.role.status !== 'ACTIVE') {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        AUTH_MESSAGES.ROLE.INACTIVE
      );
    }

    const googleLinked = Boolean(
      typeof user.googleId === 'string' &&
      user.googleId.trim().length > 0
    );

    const sanitizedProfile = this._sanitizeUser(user);

    return {
      ...sanitizedProfile,
      googleLinked,
    };
  }

  async checkAdminExists() {
    const adminRole = await authRepository.findRoleByCode('TENANT_ADMIN');
    if (!adminRole) return false;

    const adminCount = await User.countDocuments({
      role: adminRole._id,
      isDeleted: false,
      status: 'ACTIVE',
    });

    return adminCount > 0;
  }
/**
 * Update User Profile
 */
async updateProfile(userId, payload) {
    const {
        fullName,
        mobileNumber,
        username,
    } = payload;

    // Check user exists
    const user =
        await authRepository.findUserById(userId);

    if (!user) {
        throw new ApiError(
            StatusCodes.NOT_FOUND,
            AUTH_MESSAGES.USER.NOT_FOUND
        );
    }

    // Username uniqueness check
    if (
        username &&
        username !== user.username
    ) {
        const existingUser =
            await authRepository.findByUsername(
                username
            );

        if (
            existingUser &&
            existingUser._id.toString() !==
                userId.toString()
        ) {
            throw new ApiError(
                StatusCodes.CONFLICT,
                AUTH_MESSAGES.USER.USERNAME_ALREADY_EXISTS
            );
        }
    }

    // Prepare update payload
    const updateData = {};

    if (fullName !== undefined) {
        updateData.fullName = fullName;
    }

    if (mobileNumber !== undefined) {
        updateData.mobileNumber =
            mobileNumber;
    }

    if (username !== undefined) {
        updateData.username = username;
    }

    // Update profile
    const updatedUser =
        await authRepository.updateUserById(
            userId,
            updateData
        );

    return updatedUser;
}

}
export default new AuthService();