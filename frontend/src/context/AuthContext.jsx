import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

import authService from "../services/auth.service";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const token =
      localStorage.getItem("token") ||
      localStorage.getItem("accessToken") ||
      localStorage.getItem("jwt") ||
      localStorage.getItem("authToken");
    const storedUser = localStorage.getItem("user");

    if (token && storedUser) {
      try {
        return JSON.parse(storedUser);
      } catch {
        // Ignore malformed stored user payload and fall back to null.
      }
    }

    return null;
  });

  const [loading, setLoading] = useState(true);
  const [pendingGoogleRegistration, setPendingGoogleRegistration] = useState(null);

  useEffect(() => {
    const handleAuthCleared = () => {
      setUser(null);
    };

    window.addEventListener("auth-cleared", handleAuthCleared);

    return () => {
      window.removeEventListener("auth-cleared", handleAuthCleared);
    };
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkAdmin = async () => {
    try {
      const response = await authService.checkAdmin();
      return response.data.adminExists;
    } catch (error) {
      console.error(error);
      return true;
    }
  };

  const clearGoogleRegistration = () => {
    setPendingGoogleRegistration(null);
  };

  const startGoogleRegistration = ({ credential, profile }) => {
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
  };

  const clearAuthStorage = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("accessToken");
    localStorage.removeItem("jwt");
    localStorage.removeItem("authToken");
    localStorage.removeItem("refreshToken");
    localStorage.removeItem("user");
    sessionStorage.clear();
  };

  const persistAuthSession = (response) => {
    const authPayload = response?.data?.data || response?.data || response || {};
    const { user, accessToken, refreshToken } = authPayload;

    if (accessToken) {
      localStorage.setItem("token", accessToken);
      localStorage.setItem("accessToken", accessToken);
    }

    if (refreshToken) {
      localStorage.setItem("refreshToken", refreshToken);
    }

    if (user) {
      localStorage.setItem("user", JSON.stringify(user));
      setUser(user);
    }

    return authPayload;
  };

  const login = async (payload) => {
    clearAuthStorage();
    clearGoogleRegistration();

    const response = await authService.login(payload);
    persistAuthSession(response);

    return response;
  };

  const googleLogin = async (credential) => {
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
    persistAuthSession(response);

    return response;
  };

  const register = async (payload) => {
    const response = await authService.register(payload);
    clearGoogleRegistration();
    persistAuthSession(response);

    return response;
  };

  const googleRegister = async (payload) => {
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
    persistAuthSession(response);
    clearGoogleRegistration();

    return response;
  };

   const logout = async () => {
    try {
      await authService.logout();
    } catch (error) {
      console.error(error);
    }
    clearAuthStorage();
    clearGoogleRegistration();
    setUser(null);
  };

  const forgotPassword = async (email) => {
    return authService.forgotPassword(email);
  };

  const resetPassword = async (token, password) => {
    return authService.resetPassword(token, password);
  };

  const changePassword = async (oldPassword, newPassword) => {
    return authService.changePassword(oldPassword, newPassword);
  };

  const getProfile = async () => {
    const response = await authService.getProfile();
    const profileUser =
      response?.data?.data || response?.data || null;

    if (
      profileUser &&
      typeof profileUser === "object" &&
      !Array.isArray(profileUser)
    ) {
      localStorage.setItem("user", JSON.stringify(profileUser));
      setUser(profileUser);
    }

    return response;
  };

  const linkGoogleAccount = async (credential, currentPassword) => {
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
        localStorage.setItem("user", JSON.stringify(nextUser));
        return nextUser;
      });
    }

    return {
      ...response,
      profile: refreshedProfile,
    };
  };

  const updateProfile = async (payload) => {
    const response = await authService.updateProfile(payload);
    const updatedUser = response?.data?.data || response?.data || response || {};

    if (updatedUser?.user) {
      localStorage.setItem("user", JSON.stringify(updatedUser.user));
      setUser(updatedUser.user);
    } else if (updatedUser && typeof updatedUser === "object") {
      localStorage.setItem("user", JSON.stringify(updatedUser));
      setUser(updatedUser);
    }

    return response;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        googleLogin,
        pendingGoogleRegistration,
        startGoogleRegistration,
        clearGoogleRegistration,
        register,
        googleRegister,
        linkGoogleAccount,
        logout,
        checkAdmin,
        forgotPassword,
        resetPassword,
        changePassword,
        getProfile,
        updateProfile,
        isAuthenticated: !!user || !!localStorage.getItem("token") || !!localStorage.getItem("accessToken"),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);