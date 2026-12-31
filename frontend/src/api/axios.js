import axios from "axios";
import { showError } from "../utils/toastService";
import { getFriendlyMessage } from "../utils/errorMapper";
import {
  clearAuthStorage,
  getAuthSessionSnapshot,
  getStoredAccessToken,
  getStoredRefreshToken,
  isSessionStillCurrent,
  setStoredTokens,
} from "../utils/authStorage";

const PUBLIC_AUTH_PATHS = new Set([
  "/auth/login",
  "/auth/google",
  "/auth/google/register",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/reset-password/validate",
  "/auth/refresh-token",
]);

const GOOGLE_LINK_PATH = "/auth/google/link";

// Exact 401 messages produced by authMiddleware / errorHandler for invalid or
// expired JWT sessions (distinct from wrong current password or Google token errors).
const SESSION_EXPIRED_MESSAGES = new Set([
  "token expired",
  "invalid token",
  "invalid token.",
  "authentication is required.",
]);

const resolveBaseURL = () => {
  const envBase = import.meta.env.VITE_API_URL;
  if (envBase && typeof envBase === "string" && envBase.trim() !== "") {
    return envBase.trim().replace(/\/+$/, "");
  }
  return "/api/v1";
};

const API_BASE_URL = resolveBaseURL();

const getBaseOriginAndPath = (baseURL = API_BASE_URL) => {
  const fallbackOrigin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "http://localhost";

  const parsed = new URL(baseURL || "/api/v1", fallbackOrigin);
  const normalizedPath = parsed.pathname.replace(/\/+$/, "");

  return {
    origin: parsed.origin,
    basePath: normalizedPath === "/" ? "" : normalizedPath,
  };
};

const resolveRequestTarget = (url, baseURL = API_BASE_URL) => {
  if (typeof url !== "string" || !url.trim()) {
    return null;
  }

  const { origin: trustedOrigin, basePath } = getBaseOriginAndPath(baseURL);
  const baseHref = `${trustedOrigin}${basePath ? `${basePath}/` : "/"}`;

  let parsed;
  try {
    parsed = new URL(url.trim(), baseHref);
  } catch {
    return null;
  }

  let pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  if (basePath && (pathname === basePath || pathname.startsWith(`${basePath}/`))) {
    pathname = pathname.slice(basePath.length) || "/";
  }

  return {
    origin: parsed.origin,
    isTrustedOrigin: parsed.origin === trustedOrigin,
    pathname: pathname.toLowerCase(),
  };
};

const isPublicAuthEndpoint = (url, baseURL = API_BASE_URL) => {
  const target = resolveRequestTarget(url, baseURL);
  if (!target || !target.isTrustedOrigin) {
    return false;
  }

  return PUBLIC_AUTH_PATHS.has(target.pathname);
};

const stripAuthorizationHeader = (config) => {
  if (!config?.headers) return;

  if (typeof config.headers.delete === "function") {
    config.headers.delete("Authorization");
  } else {
    delete config.headers.Authorization;
    delete config.headers.authorization;
  }
};

const shouldAttemptTokenRefresh = (error, originalRequest) => {
  if (error?.response?.status !== 401 || !originalRequest || originalRequest._retry) {
    return false;
  }

  const baseURL = originalRequest.baseURL || API_BASE_URL;
  const target = resolveRequestTarget(originalRequest.url, baseURL);

  if (!target?.isTrustedOrigin || isPublicAuthEndpoint(originalRequest.url, baseURL)) {
    return false;
  }

  if (target.pathname === GOOGLE_LINK_PATH) {
    const message =
      typeof error.response?.data?.message === "string"
        ? error.response.data.message.trim().toLowerCase()
        : "";

    return SESSION_EXPIRED_MESSAGES.has(message);
  }

  return true;
};

const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

/*
|--------------------------------------------------------------------------
| Request Interceptor
|--------------------------------------------------------------------------
*/

axiosInstance.interceptors.request.use(
  (config) => {
    const baseURL = config.baseURL || API_BASE_URL;
    const target = resolveRequestTarget(config.url, baseURL);
    const isPublicAuth = isPublicAuthEndpoint(config.url, baseURL);

    if (isPublicAuth || !target?.isTrustedOrigin) {
      stripAuthorizationHeader(config);
      return config;
    }

    const token = getStoredAccessToken();
    config._authSession = getAuthSessionSnapshot();

    if (token) {
      if (config.headers && typeof config.headers.set === "function") {
        config.headers.set("Authorization", `Bearer ${token}`);
      } else {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

const clearStoredAuthCredentials = () => {
  clearAuthStorage();
};

let activeRefresh = null;

const refreshAccessTokenSingleFlight = async (expectedSession) => {
  if (!isSessionStillCurrent(expectedSession)) {
    throw Object.assign(new Error("Stale authentication session"), {
      _staleSessionIgnored: true,
    });
  }

  const sessionKey = `${expectedSession.epoch}:${expectedSession.isPersistent ? "L" : "S"}:${expectedSession.refreshTokenId || "none"}`;

  if (activeRefresh && activeRefresh.key === sessionKey) {
    return activeRefresh.promise;
  }

  const promise = (async () => {
    if (!isSessionStillCurrent(expectedSession)) {
      throw Object.assign(new Error("Stale authentication session"), {
        _staleSessionIgnored: true,
      });
    }

    const refreshToken = getStoredRefreshToken();
    if (!refreshToken) {
      throw new Error("Refresh token missing");
    }

    const response = await axios.post(
      `${API_BASE_URL}/auth/refresh-token`,
      { refreshToken }
    );

    if (!isSessionStillCurrent(expectedSession)) {
      throw Object.assign(new Error("Stale refresh response ignored"), {
        _staleSessionIgnored: true,
      });
    }

    const tokenPayload = response?.data?.data || response?.data || {};
    const { accessToken, refreshToken: newRefreshToken } = tokenPayload;

    if (!accessToken || !newRefreshToken) {
      throw new Error("Invalid refresh token response");
    }

    const writeRes = setStoredTokens(
      { accessToken, refreshToken: newRefreshToken },
      expectedSession.isPersistent
    );
    if (!writeRes?.ok) {
      throw Object.assign(new Error("Unable to persist refreshed session"), {
        _storageWriteFailed: true,
      });
    }

    return accessToken;
  })().finally(() => {
    if (activeRefresh?.promise === promise) {
      activeRefresh = null;
    }
  });

  activeRefresh = { key: sessionKey, promise };
  return promise;
};

/*
|--------------------------------------------------------------------------
| Response Interceptor
|--------------------------------------------------------------------------
*/

axiosInstance.interceptors.response.use(
  (response) => response,

  async (error) => {
    const originalRequest = error.config;

    if (shouldAttemptTokenRefresh(error, originalRequest)) {
      const expectedSession = originalRequest?._authSession;
      if (!expectedSession || !isSessionStillCurrent(expectedSession)) {
        return Promise.reject(
          Object.assign(error, { _staleSessionIgnored: true })
        );
      }

      originalRequest._retry = true;

      try {
        const accessToken = await refreshAccessTokenSingleFlight(expectedSession);

        if (getStoredAccessToken() !== accessToken) {
          return Promise.reject(
            Object.assign(new Error("Session changed before replay"), {
              _staleSessionIgnored: true,
            })
          );
        }

        if (originalRequest.headers && typeof originalRequest.headers.set === "function") {
          originalRequest.headers.set("Authorization", `Bearer ${accessToken}`);
        } else {
          originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        }

        return axiosInstance(originalRequest);
      } catch (refreshError) {
        const isStaleSessionRequest =
          !refreshError?._storageWriteFailed &&
          (Boolean(refreshError?._staleSessionIgnored) ||
            !isSessionStillCurrent(expectedSession));

        if (isStaleSessionRequest) {
          return Promise.reject(
            Object.assign(refreshError, { _staleSessionIgnored: true })
          );
        }

        clearStoredAuthCredentials();
        window.dispatchEvent(new Event("auth-cleared"));

        const markedError = new Error(refreshError.message);
        Object.assign(markedError, refreshError);
        markedError._sessionExpiredHandled = true;

        if (!originalRequest?.skipErrorToast) {
          showError("Your session has expired. Please log in again to continue.");
        }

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

export { isPublicAuthEndpoint, shouldAttemptTokenRefresh };
export default axiosInstance;
