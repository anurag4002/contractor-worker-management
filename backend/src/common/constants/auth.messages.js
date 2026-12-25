const AUTH_MESSAGES = {
  REGISTER: {
    SUCCESS: 'User registered successfully.',
  },

  LOGIN: {
    SUCCESS: 'Login successful.',
    INVALID_CREDENTIALS: 'Invalid email or password.',
    ACCOUNT_LOCKED:
      'Your account is temporarily locked. Please try again later.',
    ACCOUNT_INACTIVE:
      'Your account is inactive. Please contact the administrator.',
  },

  GOOGLE: {
    ACCOUNT_LINK_REQUIRED:
      'An account with this email already exists. Please sign in with your password to link your Google account.',
    REGISTRATION_REQUIRED:
      'No account is linked to this Google account. Please register first.',
    LINK_SUCCESS: 'Google account linked successfully.',
    EMAIL_MISMATCH:
      'The Google account email must match your current account email.',
    ALREADY_LINKED_TO_OTHER:
      'This Google account is already linked to another user.',
    ALREADY_LINKED:
      'A Google account is already linked to your account.',
    LINK_STATE_CHANGED:
      'Your account details changed during verification. Please sign in again and retry linking your Google account.',
    INVALID_PASSWORD: 'Current password is incorrect.',
    TENANT_REQUIRED: 'Tenant context is required for this account.',
    TENANT_NOT_FOUND: 'Associated tenant account not found.',
    TENANT_INACTIVE:
      'Your organization account is inactive or suspended. Please contact the administrator.',
  },

  LOGOUT: {
    SUCCESS: 'Logout successful.',
  },

  USER: {
    NOT_FOUND: 'User not found.',
    EMAIL_ALREADY_EXISTS: 'Email already exists.',
    MOBILE_ALREADY_EXISTS: 'Mobile number already exists.',
    USERNAME_ALREADY_EXISTS: 'Username already exists.',
  },

  ROLE: {
    NOT_FOUND: 'Role not found.',
    INACTIVE: 'Assigned role is inactive.',
  },

  PASSWORD: {
    CHANGED: 'Password changed successfully.',
    RESET_SUCCESS: 'Password reset successfully.',
    INVALID: 'Invalid password.',
    SAME_AS_OLD:
      'New password must be different from old password.',
  },

  TOKEN: {
    INVALID: 'Invalid token.',
    EXPIRED: 'Token has expired.',
    REFRESH_REQUIRED: 'Refresh token is required.',
    REFRESH_SUCCESS: 'Access token refreshed successfully.',
  },

  PROFILE: {
    FETCH_SUCCESS: 'Profile fetched successfully.',
    UPDATE_SUCCESS: 'Profile updated successfully.',
  },

  UNAUTHORIZED: 'Authentication is required.',

  FORBIDDEN:
    'You do not have permission to perform this action.',
};

export default AUTH_MESSAGES;
