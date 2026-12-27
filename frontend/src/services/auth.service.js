import axios from "../api/axios";

const authService = {
  /*
  |--------------------------------------------------------------------------
  | Authentication
  |--------------------------------------------------------------------------
  */

  checkAdmin: async () => {
    const { data } = await axios.get(
      "/auth/check-admin"
    );

    return data;
  },

  login: async (payload) => {
    const { data } = await axios.post(
      "/auth/login",
      payload
    );

    return data;
  },

  googleLogin: async (credential) => {
    const { data } = await axios.post(
      "/auth/google",
      { credential },
      { skipErrorToast: true }
    );

    return data;
  },

  register: async (payload) => {
    const { data } = await axios.post(
      "/auth/register",
      payload
    );

    return data;
  },

  googleRegister: async (payload) => {
    const { data } = await axios.post(
      "/auth/google/register",
      payload,
      { skipErrorToast: true }
    );

    return data;
  },

  linkGoogleAccount: async (credential, currentPassword) => {
    const { data } = await axios.post(
      "/auth/google/link",
      {
        credential,
        currentPassword,
      },
      { skipErrorToast: true }
    );

    return data;
  },

  logout: async () => {
    const { data } = await axios.post(
      "/auth/logout"
    );

    return data;
  },

  refreshToken: async (refreshToken) => {
    const { data } = await axios.post(
      "/auth/refresh-token",
      {
        refreshToken,
      }
    );

    return data;
  },

  /*
  |--------------------------------------------------------------------------
  | Password
  |--------------------------------------------------------------------------
  */

  forgotPassword: async (email, config = {}) => {
    const { data } = await axios.post(
      "/auth/forgot-password",
      {
        email,
      },
      {
        skipErrorToast: true,
        signal: config.signal,
      }
    );

    return data;
  },

  validateResetToken: async (token, config = {}) => {
    const { data } = await axios.post(
      "/auth/reset-password/validate",
      {
        token,
      },
      {
        skipErrorToast: true,
        signal: config.signal,
      }
    );

    return data;
  },

  resetPassword: async (token, password, config = {}) => {
    const { data } = await axios.post(
      "/auth/reset-password",
      {
        token,
        password,
      },
      {
        skipErrorToast: true,
        signal: config.signal,
      }
    );

    return data;
  },

  changePassword: async (
    oldPassword,
    newPassword
  ) => {
    const { data } = await axios.post(
      "/auth/change-password",
      {
        oldPassword,
        newPassword,
      }
    );

    return data;
  },

  /*
  |--------------------------------------------------------------------------
  | Profile
  |--------------------------------------------------------------------------
  */

  getProfile: async (config = {}) => {
    const { data } = await axios.get(
      "/auth/profile",
      config
    );

    return data;
  },

  getMyTenant: async () => {
    const { data } = await axios.get(
      "/tenants/me"
    );

    return data.data;
  },

  updateProfile: async (payload) => {
    const { data } = await axios.put(
      "/auth/profile",
      payload
    );

    return data;
  },
};

export default authService;