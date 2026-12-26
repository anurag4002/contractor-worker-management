import { Router } from "express";

import authController from "../controllers/auth.controller.js";

import validate from "../middlewares/validate.middleware.js";
import authMiddleware from "../middlewares/auth.middleware.js";
import {
  registerLimiter,
  loginLimiter,
  passwordResetValidateLimiter,
} from "../middlewares/rateLimit.middleware.js";

import {
  registerSchema,
  googleRegisterSchema,
  loginSchema,
  googleLoginSchema,
  googleLinkSchema,
  refreshTokenSchema,
  forgotPasswordSchema,
  validateResetTokenSchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateProfileSchema,
} from "../validators/auth.validator.js";

const router = Router();
/*
|--------------------------------------------------------------------------
| Public Routes
|--------------------------------------------------------------------------
*/

router.post(
  "/register",
  registerLimiter,
  validate(registerSchema),
  authController.register
);

router.post(
  "/google/register",
  registerLimiter,
  validate(googleRegisterSchema, "body", { stripUnknown: false }),
  authController.googleRegister
);

router.post(
  "/login",
  loginLimiter,
  validate(loginSchema),
  authController.login
);

router.post(
  "/google",
  loginLimiter,
  validate(googleLoginSchema),
  authController.googleLogin
);

router.post(
  "/refresh-token",
  validate(refreshTokenSchema),
  authController.refreshToken
);

router.post(
  "/forgot-password",
  validate(forgotPasswordSchema),
  authController.forgotPassword
);

router.post(
  "/reset-password/validate",
  passwordResetValidateLimiter,
  validate(validateResetTokenSchema),
  authController.validateResetToken
);

router.post(
  "/reset-password",
  validate(resetPasswordSchema),
  authController.resetPassword
);

/*
|--------------------------------------------------------------------------
| Protected Routes
|--------------------------------------------------------------------------
*/

router.post(
  "/google/link",
  authMiddleware,
  loginLimiter,
  validate(googleLinkSchema, "body", { stripUnknown: false }),
  authController.linkGoogleAccount
);

router.post(
  "/logout",
  authMiddleware,
  authController.logout
);

router.post(
  "/change-password",
  authMiddleware,
  validate(changePasswordSchema),
  authController.changePassword
);

router.get(
  "/profile",
  authMiddleware,
  authController.getProfile
);

router.get(
  "/check-admin",
  authController.checkAdmin
);

router.put(
  "/profile",
  authMiddleware,
  validate(updateProfileSchema),
  authController.updateProfile
);


export default router;