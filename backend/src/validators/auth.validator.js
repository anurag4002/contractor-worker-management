import Joi from 'joi';

const baseRegisterFields = {
  fullName: Joi.string()
    .trim()
    .min(2)
    .max(100)
    .required()
    .messages({
      'string.empty': 'Full name is required.',
      'any.required': 'Full name is required.',
      'string.min': 'Full name must contain at least 2 characters.',
      'string.max': 'Full name cannot exceed 100 characters.',
    }),

  mobileNumber: Joi.string()
    .pattern(/^[6-9]\d{9}$/)
    .required()
    .messages({
      'string.empty': 'Mobile number is required.',
      'any.required': 'Mobile number is required.',
      'string.pattern.base':
        'Please enter a valid 10-digit Indian mobile number.',
    }),

  username: Joi.string()
    .trim()
    .min(3)
    .max(30)
    .pattern(/^[a-zA-Z0-9._]{3,30}$/)
    .messages({
      'string.pattern.base':
        'Username can only contain letters, numbers, dots and underscores (3-30 characters).',
      'string.min': 'Username must contain at least 3 characters.',
      'string.max': 'Username cannot exceed 30 characters.',
    }),

  password: Joi.string()
    .min(8)
    .max(20)
    .pattern(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/
    )
    .required()
    .messages({
      'string.pattern.base':
        'Password must contain uppercase, lowercase, number and special character.',
    }),

  companyName: Joi.string()
    .trim()
    .min(2)
    .max(150)
    .messages({
      'string.min': 'Company name must contain at least 2 characters.',
      'string.max': 'Company name cannot exceed 150 characters.',
    }),

  address: Joi.string()
    .trim()
    .allow('', null)
    .optional(),

  city: Joi.string()
    .trim()
    .allow('', null)
    .optional(),

  district: Joi.string()
    .trim()
    .allow('', null)
    .optional(),

  state: Joi.string()
    .trim()
    .allow('', null)
    .optional(),

  pincode: Joi.string()
    .trim()
    .allow('', null)
    .optional(),

  billingCycle: Joi.string()
    .valid('MONTHLY', 'YEARLY')
    .optional()
    .default('MONTHLY')
    .messages({
      'any.only': 'Billing cycle must be MONTHLY or YEARLY.',
    }),
};

/**
 * Register Validation
 * Supports both SUPER_ADMIN (first user) and TENANT_ADMIN registration
 */
export const registerSchema = Joi.object({
  ...baseRegisterFields,

  email: Joi.string()
    .email()
    .required()
    .messages({
      'string.empty': 'Email is required.',
      'any.required': 'Email is required.',
      'string.email': 'Please enter a valid email address.',
    }),
});

/**
 * Google-assisted Contractor Registration Validation
 * Email, googleId, verification status, role, and tenant are strictly derived
 * server-side from the verified Google token and registration rules.
 */
export const googleRegisterSchema = Joi.object({
  credential: Joi.string()
    .trim()
    .required()
    .messages({
      'string.base': 'Google credential must be a string.',
      'string.empty': 'Google credential is required.',
      'any.required': 'Google credential is required.',
    }),

  ...baseRegisterFields,

  companyName: baseRegisterFields.companyName.required().messages({
    'string.empty': 'Company name is required.',
    'any.required': 'Company name is required.',
  }),
}).unknown(false);

/**
 * Login Validation
 */
export const loginSchema = Joi.object({
  email: Joi.string()
  .email()
  .required()
  .messages({
    'string.empty': 'Email is required.',
    'any.required': 'Email is required.',
    'string.email': 'Please enter a valid email address.',
  }),

  password: Joi.string()
    .required(),
});

/**
 * Google Login Validation
 */
export const googleLoginSchema = Joi.object({
  credential: Joi.string()
    .trim()
    .required()
    .messages({
      'string.base': 'Google credential must be a string.',
      'string.empty': 'Google credential is required.',
      'any.required': 'Google credential is required.',
    }),
});

/**
 * Google Account Linking Validation
 */
export const googleLinkSchema = Joi.object({
  credential: Joi.string()
    .trim()
    .required()
    .messages({
      'string.base': 'Google credential must be a string.',
      'string.empty': 'Google credential is required.',
      'any.required': 'Google credential is required.',
    }),

  currentPassword: Joi.string()
    .required()
    .messages({
      'string.base': 'Current password must be a string.',
      'string.empty': 'Current password is required.',
      'any.required': 'Current password is required.',
    }),
}).unknown(false);

/**
 * Refresh Token Validation
 */
export const refreshTokenSchema = Joi.object({
  refreshToken: Joi.string()
    .required(),
});

/**
 * Forgot Password Validation
 */
export const forgotPasswordSchema = Joi.object({
  email: Joi.string()
    .email()
    .required(),
});

/**
 * Validate Reset Token
 */
export const validateResetTokenSchema = Joi.object({
  token: Joi.string()
    .trim()
    .required(),
});

/**
 * Reset Password Validation
 */
export const resetPasswordSchema = Joi.object({
  token: Joi.string()
    .required(),

  password: Joi.string()
    .min(8)
    .max(20)
    .pattern(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/
    )
    .required()
    .messages({
      'string.pattern.base':
        'Password must contain uppercase, lowercase, number and special character.',
    }),
});

/**
 * Change Password Validation
 */
export const changePasswordSchema = Joi.object({
  oldPassword: Joi.string()
    .required(),

  newPassword: Joi.string()
    .min(8)
    .max(20)
    .pattern(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/
    )
    .required()
    .messages({
      'string.pattern.base':
        'Password must contain uppercase, lowercase, number and special character.',
    }),
});
export const updateProfileSchema = Joi.object({
  fullName: Joi.string()
    .trim()
    .min(2)
    .max(100)
    .messages({
      'string.base': 'Full name must be a string.',
      'string.empty': 'Full name is required.',
      'string.min': 'Full name must contain at least 2 characters.',
      'string.max': 'Full name cannot exceed 100 characters.',
    }),

  mobileNumber: Joi.string()
    .pattern(/^[6-9]\d{9}$/)
    .messages({
      'string.pattern.base':
        'Please enter a valid 10-digit Indian mobile number.',
    }),

  username: Joi.string()
    .trim()
    .min(3)
    .max(30)
    .lowercase()
    .messages({
      'string.min':
        'Username must contain at least 3 characters.',
      'string.max':
        'Username cannot exceed 30 characters.',
    }),
})
  .min(1)
  .messages({
    'object.min':
      'At least one field is required to update the profile.',
  });