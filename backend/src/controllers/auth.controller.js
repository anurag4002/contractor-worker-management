import { StatusCodes } from 'http-status-codes';

import authService from '../services/auth.service.js';

import ApiResponse from '../common/helpers/ApiResponse.js';
import asyncHandler from '../common/helpers/asyncHandler.js';

import AUTH_MESSAGES from '../common/constants/auth.messages.js';


/**
 * Register User
 */
const register = asyncHandler(async (req, res) => {
    console.log('[AUTH] register hit', {
      method: req.method,
      path: req.originalUrl,
      hasBody: !!req.body,
      bodyKeys: req.body ? Object.keys(req.body) : [],
    });

    const user = await authService.register(req.body);

    return ApiResponse.created(
        res,
        user,
        AUTH_MESSAGES.REGISTER.SUCCESS
    );
});

/**
 * Register Contractor via verified Google ID Token
 */
const googleRegister = asyncHandler(async (req, res) => {
    const user = await authService.googleRegister(req.body);

    return ApiResponse.created(
        res,
        user,
        AUTH_MESSAGES.REGISTER.SUCCESS
    );
});

/**
 * Login User
 */
const login = asyncHandler(async (req, res) => {
    
    const result = await authService.login(req.body);

    return ApiResponse.success(
        res,
        result,
        AUTH_MESSAGES.LOGIN.SUCCESS
    );
});

/**
 * Login User with Google ID Token
 */
const googleLogin = asyncHandler(async (req, res) => {
    const { credential } = req.body;

    const result = await authService.googleLogin(credential);

    if (result.outcome !== 'AUTHENTICATED') {
        return res.status(result.statusCode).json({
            success: false,
            statusCode: result.statusCode,
            message: result.message,
            code: result.data.code,
            data: result.data,
        });
    }

    return ApiResponse.success(
        res,
        {
            user: result.user,
            accessToken: result.accessToken,
            refreshToken: result.refreshToken,
            tenantId: result.tenantId,
        },
        AUTH_MESSAGES.LOGIN.SUCCESS
    );
});

/**
 * Link Google Account to Authenticated User
 */
const linkGoogleAccount = asyncHandler(async (req, res) => {
    const { credential, currentPassword } = req.body;

    const result = await authService.linkGoogleAccount(
        req.user.userId,
        credential,
        currentPassword
    );

    return ApiResponse.success(
        res,
        result,
        AUTH_MESSAGES.GOOGLE.LINK_SUCCESS
    );
});
/**
 * Refresh Access Token
 */
const refreshToken = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;

    const tokens = await authService.refreshToken(refreshToken);

    return ApiResponse.success(
        res,
        tokens,
        AUTH_MESSAGES.TOKEN.REFRESH_SUCCESS
    );
});
/**
 * Logout User
 */
const logout = asyncHandler(async (req, res) => {
    await authService.logout(req.user.userId);

    return ApiResponse.success(
        res,
        null,
        AUTH_MESSAGES.LOGOUT.SUCCESS
    );
});
/**
 * Forgot Password
 */
const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;

    const result = await authService.forgotPassword(email);

    return ApiResponse.success(
        res,
        { message: result.message },
        result.message
    );
});
/**
 * Validate Reset Password Token (non-consuming)
 */
const validateResetToken = asyncHandler(async (req, res) => {
    const { token } = req.body;

    const result = await authService.validateResetToken(token);

    return ApiResponse.success(
        res,
        result,
        'Reset token is valid.'
    );
});
/**
 * Reset Password
 */
const resetPassword = asyncHandler(async (req, res) => {
    const { token, password } = req.body;

    const result = await authService.resetPassword(
        token,
        password
    );

    return ApiResponse.success(
        res,
        result,
        AUTH_MESSAGES.PASSWORD.RESET_SUCCESS
    );
});
/**
 * Change Password
 */
const changePassword = asyncHandler(async (req, res) => {
    const { oldPassword, newPassword } = req.body;

    await authService.changePassword(
        req.user.userId,
        oldPassword,
        newPassword
    );

    return ApiResponse.success(
        res,
        null,
        AUTH_MESSAGES.PASSWORD.CHANGED
    );
});
/**
 * Get User Profile
 */
const getProfile = asyncHandler(async (req, res) => {
    const profile = await authService.getProfile(
        req.user.userId
    );

    return ApiResponse.success(
        res,
        profile,
        AUTH_MESSAGES.PROFILE.FETCH_SUCCESS
    );
});

/**
 * Check if admin exists (for initial setup redirect)
 */
const checkAdmin = asyncHandler(async (req, res) => {
    const adminExists = await authService.checkAdminExists();

    return ApiResponse.success(
        res,
        { adminExists },
        'Admin check completed.'
    );
});

/**
 * Update User Profile
 */
const updateProfile = asyncHandler(async (req, res) => {
    const updatedProfile = await authService.updateProfile(
        req.user.userId,
        req.body
    );

    return ApiResponse.success(
        res,
        updatedProfile,
        AUTH_MESSAGES.PROFILE.UPDATE_SUCCESS
    );
});

export default {
    register,
    googleRegister,
    login,
    googleLogin,
    linkGoogleAccount,
    refreshToken,
    logout,
    forgotPassword,
    validateResetToken,
    resetPassword,
    changePassword,
    getProfile,
    updateProfile,
    checkAdmin,
};