import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import authService from "../services/auth.service";
import {
  AUTH_SYNC_CHANNEL,
  TAB_SYNC_ID,
  bumpAuthSessionEpoch,
  clearAuthStorage,
  clearSessionAuthStorage,
  getLastLocalMutationAt,
  getStoredAccessToken,
  getStoredRefreshToken,
  getStoredUser,
  setAuthSession,
  setStoredUser,
} from "../utils/authStorage";

const AuthContext = createContext(null);

const isJwtExpired = (token) => {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) {
    return false;
  }

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp !== "number") return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
};

const hasUsableStoredUser = (candidate) =>
  Boolean(candidate && (candidate._id || candidate.id) && candidate.role);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const token = getStoredAccessToken();
    const parsedUser = getStoredUser();
    return token && parsedUser ? parsedUser : null;
  });

  const [hasValidSession, setHasValidSession] = useState(() => {
    const token = getStoredAccessToken();
    const parsedUser = getStoredUser();
    return Boolean(token && !isJwtExpired(token) && hasUsableStoredUser(parsedUser));
  });

  const [loading, setLoading] = useState(() => {
    const token = getStoredAccessToken();
    const refreshToken = getStoredRefreshToken();
    const parsedUser = getStoredUser();

    if (!token && !refreshToken) {
      return false;
    }

    // Only skip blocking startup validation when we already have a non-expired
    // access token and a complete stored user object.
    if (token && !isJwtExpired(token) && hasUsableStoredUser(parsedUser)) {
      return false;
    }

    return true;
  });
  const [pendingGoogleRegistration, setPendingGoogleRegistration] = useState(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const lastTokenRef = useRef(getStoredAccessToken());

  const clearLocalSession = useCallback(() => {
    clearAuthStorage();
    lastTokenRef.current = null;
    setPendingGoogleRegistration(null);
    setUser(null);
    setHasValidSession(false);
    setSessionEpoch((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const handleAuthCleared = () => {
      lastTokenRef.current = null;
      setUser(null);
      setHasValidSession(false);
      setSessionEpoch((prev) => prev + 1);
    };

    const syncFromStorage = () => {
      bumpAuthSessionEpoch(false);
      const token = getStoredAccessToken();
      const refreshToken = getStoredRefreshToken();
      const parsedUser = getStoredUser();

      if (!token && !refreshToken) {
        lastTokenRef.current = null;
        setUser(null);
        setHasValidSession(false);
        setSessionEpoch((prev) => prev + 1);
        return;
      }

      if (token && !isJwtExpired(token) && hasUsableStoredUser(parsedUser)) {
        const tokenChanged = token !== lastTokenRef.current;
        lastTokenRef.current = token;
        setUser(parsedUser);
        setHasValidSession(true);
        if (tokenChanged) {
          setSessionEpoch((prev) => prev + 1);
        }
      }
    };

    const handlePageShow = (event) => {
      if (event.persisted) {
        syncFromStorage();
      }
    };

    window.addEventListener("auth-cleared", handleAuthCleared);
    window.addEventListener("storage", syncFromStorage);
    window.addEventListener("pageshow", handlePageShow);

    let authChannel = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        authChannel = new BroadcastChannel(AUTH_SYNC_CHANNEL);
        authChannel.onmessage = (event) => {
          if (event?.data?.senderId === TAB_SYNC_ID) return;
          if (
            typeof event?.data?.timestamp === "number" &&
            event.data.timestamp <= getLastLocalMutationAt()
          ) {
            return;
          }
          const type = event?.data?.type;
          if (type === "AUTH_CLEARED") {
            clearSessionAuthStorage();
            handleAuthCleared();
          } else if (type === "SESSION_REPLACED") {
            clearSessionAuthStorage();
            syncFromStorage();
          }
        };
      } catch {
        authChannel = null;
      }
    }

    return () => {
      window.removeEventListener("auth-cleared", handleAuthCleared);
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener("pageshow", handlePageShow);
      authChannel?.close();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const initializeAuth = async () => {
      const token = getStoredAccessToken();
      const refreshToken = getStoredRefreshToken();
      const parsedUser = getStoredUser();

      if (!token && !refreshToken) {
        if (!cancelled) {
          setUser(null);
          setHasValidSession(false);
          setLoading(false);
        }
        return;
      }

      if (token && !isJwtExpired(token) && hasUsableStoredUser(parsedUser)) {
        if (!cancelled) {
          setUser(parsedUser);
          setHasValidSession(true);
          setLoading(false);
        }
        return;
      }

      try {
        const response = await authService.getProfile({ skipErrorToast: true });
        const profileUser =
          response?.data?.data || response?.data || null;

        if (
          !cancelled &&
          profileUser &&
          typeof profileUser === "object" &&
          !Array.isArray(profileUser)
        ) {
          setStoredUser(profileUser);
          setUser(profileUser);
          setHasValidSession(true);
        } else if (!cancelled) {
          clearAuthStorage();
          setUser(null);
          setHasValidSession(false);
        }
      } catch (error) {
        if (cancelled) return;
        const status = error?.response?.status;
        if (status === 401 || status === 403 || error?._sessionExpiredHandled) {
          clearAuthStorage();
          setUser(null);
          setHasValidSession(false);
        } else if (token && !isJwtExpired(token) && parsedUser) {
          setUser(parsedUser);
          setHasValidSession(true);
        } else {
          clearAuthStorage();
          setUser(null);
          setHasValidSession(false);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    initializeAuth();

    return () => {
      cancelled = true;
    };
  }, []);

  const checkAdmin = useCallback(async () => {
    try {
      const response = await authService.checkAdmin();
      return response.data.adminExists;
    } catch (error) {
      console.error(error);
      return true;
    }
  }, []);

  const clearGoogleRegistration = useCallback(() => {
    setPendingGoogleRegistration(null);
  }, []);

  const startGoogleRegistration = useCallback(({ credential, profile }) => {
    const normalizedCredential =
      typeof credential === "string" ? credential.trim() : "";
    const email =
      typeof profile?.email === "string" ? profile.email.trim().toLowerCase() : "";

    if (!normalizedCredential || !email) {
      setPendingGoogleRegistration(null);
      return false;
    }

    setPendingGoogleRegistration({
      credential: normalizedCredential,
      profile: {
        email,
        name: typeof profile?.name === "string" ? profile.name.trim() : "",
        avatar: typeof profile?.avatar === "string" ? profile.avatar : "",
      },
    });

    return true;
  }, []);

  const persistAuthSession = useCallback((response, { remember = false } = {}) => {
    const authPayload = response?.data?.data || response?.data || response || {};
    const { user, accessToken, refreshToken } = authPayload;

    const writeRes = setAuthSession({ accessToken, refreshToken, user }, Boolean(remember));
    if (!writeRes?.ok) {
      throw new Error(
        "Unable to save your session in browser storage. Please allow site storage and try again."
      );
    }

    if (user) {
      lastTokenRef.current = accessToken || getStoredAccessToken();
      setUser(user);
      setHasValidSession(Boolean(lastTokenRef.current));
      setSessionEpoch((prev) => prev + 1);
    }

    return authPayload;
  }, []);

  const login = useCallback(async (payload, options = {}) => {
    clearAuthStorage();
    clearGoogleRegistration();

    const response = await authService.login(payload);
    persistAuthSession(response, { remember: Boolean(options?.remember) });

    return response;
  }, [clearGoogleRegistration, persistAuthSession]);

  const googleLogin = useCallback(async (credential, options = {}) => {
    clearAuthStorage();
    setUser(null);

    const response = await authService.googleLogin(credential);
    const authPayload = response?.data?.data || response?.data || {};

    if (
      !response ||
      response.success !== true ||
      !authPayload.accessToken ||
      !authPayload.user
    ) {
      throw new Error("Invalid authentication response from server.");
    }

    clearGoogleRegistration();
    persistAuthSession(response, { remember: Boolean(options?.remember) });

    return response;
  }, [clearGoogleRegistration, persistAuthSession]);

  const register = useCallback(async (payload) => {
    const response = await authService.register(payload);
    clearGoogleRegistration();
    persistAuthSession(response, { remember: true });

    return response;
  }, [clearGoogleRegistration, persistAuthSession]);

  const googleRegister = useCallback(async (payload) => {
    const credential =
      typeof pendingGoogleRegistration?.credential === "string"
        ? pendingGoogleRegistration.credential.trim()
        : "";

    if (!credential) {
      const error = new Error(
        "Your Google verification expired. Please sign in with Google again."
      );
      error.code = "GOOGLE_CREDENTIAL_MISSING";
      throw error;
    }

    const requestPayload = {
      ...payload,
      credential,
    };

    const response = await authService.googleRegister(requestPayload);
    const authPayload = response?.data?.data || response?.data || {};

    if (
      !response ||
      response.success !== true ||
      !authPayload.accessToken ||
      !authPayload.user
    ) {
      throw new Error("Invalid registration response from server.");
    }

    clearAuthStorage();
    persistAuthSession(response, { remember: true });
    clearGoogleRegistration();

    return response;
  }, [pendingGoogleRegistration, persistAuthSession, clearGoogleRegistration]);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch (error) {
      console.error(error);
    }
    clearLocalSession();
  }, [clearLocalSession]);

  const forgotPassword = useCallback(async (email) => {
    return authService.forgotPassword(email);
  }, []);

  const resetPassword = useCallback(async (token, password) => {
    return authService.resetPassword(token, password);
  }, []);

  const changePassword = useCallback(async (oldPassword, newPassword) => {
    return authService.changePassword(oldPassword, newPassword);
  }, []);

  const getProfile = useCallback(async () => {
    const response = await authService.getProfile();
    const profileUser =
      response?.data?.data || response?.data || null;

    if (
      profileUser &&
      typeof profileUser === "object" &&
      !Array.isArray(profileUser)
    ) {
      setStoredUser(profileUser);
      setUser(profileUser);
    }

    return response;
  }, []);

  const linkGoogleAccount = useCallback(async (credential, currentPassword) => {
    const response = await authService.linkGoogleAccount(
      credential,
      currentPassword
    );

    let refreshedProfile = null;
    try {
      const profileResponse = await getProfile();
      refreshedProfile =
        profileResponse?.data?.data || profileResponse?.data || null;
    } catch {
      setUser((prevUser) => {
        if (!prevUser) return prevUser;
        const nextUser = { ...prevUser, googleLinked: true };
        setStoredUser(nextUser);
        return nextUser;
      });
    }

    return {
      ...response,
      profile: refreshedProfile,
    };
  }, [getProfile]);

  const updateProfile = useCallback(async (payload) => {
    const response = await authService.updateProfile(payload);
    const updatedUser = response?.data?.data || response?.data || response || {};

    if (updatedUser?.user) {
      setStoredUser(updatedUser.user);
      setUser(updatedUser.user);
    } else if (updatedUser && typeof updatedUser === "object") {
      setStoredUser(updatedUser);
      setUser(updatedUser);
    }

    return response;
  }, []);

  const isAuthenticated = Boolean(hasValidSession && user);

  const contextValue = useMemo(
    () => ({
      user,
      loading,
      sessionEpoch,
      login,
      googleLogin,
      pendingGoogleRegistration,
      startGoogleRegistration,
      clearGoogleRegistration,
      register,
      googleRegister,
      linkGoogleAccount,
      logout,
      clearLocalSession,
      checkAdmin,
      forgotPassword,
      resetPassword,
      changePassword,
      getProfile,
      updateProfile,
      isAuthenticated,
    }),
    [
      user,
      loading,
      sessionEpoch,
      login,
      googleLogin,
      pendingGoogleRegistration,
      startGoogleRegistration,
      clearGoogleRegistration,
      register,
      googleRegister,
      linkGoogleAccount,
      logout,
      clearLocalSession,
      checkAdmin,
      forgotPassword,
      resetPassword,
      changePassword,
      getProfile,
      updateProfile,
      isAuthenticated,
    ]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);