import axios from "axios";
import { showError } from "../utils/toastService";
import { getFriendlyMessage } from "../utils/errorMapper";

const PUBLIC_AUTH_PATHS = [
  "/auth/login",
  "/auth/google/register",
  "/auth/google",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/refresh-token",
];

const resolveBaseURL = () => {
  const envBase = import.meta.env.VITE_API_URL;
  if (envBase && typeof envBase === "string" && envBase.trim() !== "") {
    return envBase.trim().replace(/\/+$/, "");
  }
  return "/api/v1";
};

const API_BASE_URL = resolveBaseURL();

const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

if (typeof window !== "undefined") {
  // eslint-disable-next-line no-console
  console.log("[API] Base URL:", API_BASE_URL);
}

/*
|--------------------------------------------------------------------------
| Request Interceptor
|--------------------------------------------------------------------------
*/

axiosInstance.interceptors.request.use(
  (config) => {
    const isPublicAuth = PUBLIC_AUTH_PATHS.some((path) =>
      config.url?.startsWith(path)
    );

    console.log('[Axios] Request:', {
      method: config.method?.toUpperCase(),
      url: config.url,
      baseURL: config.baseURL,
      fullURL: config.baseURL ? `${config.baseURL}${config.url}` : config.url,
    });

    if (isPublicAuth) {
      if (config.headers) {
        delete config.headers.Authorization;
      }
      return config;
    }

    const token =
      localStorage.getItem("token") ||
      localStorage.getItem("accessToken") ||
      localStorage.getItem("jwt") ||
      localStorage.getItem("authToken");

    console.info('[AUTH DEBUG] Frontend token check', {
      url: config.url,
      hasToken: !!token,
      tokenLength: token?.length || 0,
      tokenSource: localStorage.getItem("token") ? 'token' : localStorage.getItem("accessToken") ? 'accessToken' : localStorage.getItem("jwt") ? 'jwt' : localStorage.getItem("authToken") ? 'authToken' : null,
    });

    if (token) {
      if (config.headers && typeof config.headers.set === 'function') {
        config.headers.set('Authorization', `Bearer ${token}`);
      } else {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

/*
|--------------------------------------------------------------------------
| Response Interceptor
|--------------------------------------------------------------------------
*/

axiosInstance.interceptors.response.use(
  (response) => {
    console.log('[Axios] Response:', {
      method: response.config.method?.toUpperCase(),
      url: response.config.url,
      status: response.status,
    });
    return response;
  },

  async (error) => {
    console.error('[Axios] Response error:', {
      method: error.config?.method?.toUpperCase(),
      url: error.config?.url,
      status: error.response?.status,
      data: error.response?.data,
    });

    const originalRequest = error.config;

    const isPublicAuth = PUBLIC_AUTH_PATHS.some((path) =>
      originalRequest.url?.startsWith(path)
    );

    if (error.response?.status === 401 && !originalRequest._retry && !isPublicAuth) {
      originalRequest._retry = true;

      try {
        const refreshToken =
          localStorage.getItem("refreshToken");

        if (!refreshToken) {
          throw new Error("Refresh token missing");
        }

        const response = await axios.post(
          `${API_BASE_URL}/auth/refresh-token`,
          {
            refreshToken,
          }
        );

        const {
          accessToken,
          refreshToken: newRefreshToken,
        } = response.data.data;

        localStorage.setItem(
          "token",
          accessToken
        );

        localStorage.setItem(
          "refreshToken",
          newRefreshToken
        );

        if (originalRequest.headers && typeof originalRequest.headers.set === 'function') {
          originalRequest.headers.set('Authorization', `Bearer ${accessToken}`);
        } else {
          originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        }

        return axiosInstance(originalRequest);
      } catch (refreshError) {
        localStorage.removeItem("token");
        localStorage.removeItem("refreshToken");
        localStorage.removeItem("user");

        window.dispatchEvent(new Event("auth-cleared"));

        const markedError = new Error(refreshError.message);
        Object.assign(markedError, refreshError);
        markedError._sessionExpiredHandled = true;

        showError("Your session has expired. Please log in again to continue.");

        setTimeout(() => {
          window.location.href = "/login";
        }, 300);

        return Promise.reject(markedError);
      }
    }

    if (error.response?.status !== 403 && !originalRequest?.skipErrorToast) {
      const friendlyMessage = getFriendlyMessage(error);
      showError(friendlyMessage);
    }

    return Promise.reject(error);
  }
);

export default axiosInstance;
