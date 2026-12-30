const ACCESS_TOKEN_KEYS = ["token", "accessToken", "jwt", "authToken"];
const AUTH_KEYS = [...ACCESS_TOKEN_KEYS, "refreshToken", "user"];

const safeGetStorage = (kind) => {
  if (typeof window === "undefined") return null;
  try {
    const storage = kind === "local" ? window.localStorage : window.sessionStorage;
    const probeKey = "__auth_storage_probe__";
    storage.setItem(probeKey, "1");
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return null;
  }
};

const safeGetItem = (storage, key) => {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

const safeSetItem = (storage, key, value) => {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

const safeRemoveItem = (storage, key) => {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Ignore inaccessible storage during cleanup.
  }
};

const clearStorageAuthKeys = (storage) => {
  if (!storage) return;
  for (const key of AUTH_KEYS) {
    safeRemoveItem(storage, key);
  }
};

const readAccessTokenFrom = (storage) => {
  if (!storage) return null;
  for (const key of ACCESS_TOKEN_KEYS) {
    const val = safeGetItem(storage, key);
    if (val) return val;
  }
  return null;
};

/**
 * Resolves the active auth storage deterministically.
 * Tab-scoped sessionStorage takes precedence over localStorage if present,
 * preventing cross-storage token duplication and stale persistent overrides.
 */
export const getActiveAuthStorage = () => {
  const session = safeGetStorage("session");
  const local = safeGetStorage("local");

  if (
    session &&
    (readAccessTokenFrom(session) || safeGetItem(session, "refreshToken"))
  ) {
    return session;
  }

  if (
    local &&
    (readAccessTokenFrom(local) || safeGetItem(local, "refreshToken"))
  ) {
    return local;
  }

  return session || local;
};

export const isPersistentSession = () => {
  const session = safeGetStorage("session");
  const local = safeGetStorage("local");
  if (
    session &&
    (readAccessTokenFrom(session) || safeGetItem(session, "refreshToken"))
  ) {
    return false;
  }
  return Boolean(
    local && (readAccessTokenFrom(local) || safeGetItem(local, "refreshToken"))
  );
};

export const getStoredAccessToken = () => {
  const session = safeGetStorage("session");
  const sessionToken = readAccessTokenFrom(session);
  if (sessionToken) return sessionToken;

  const local = safeGetStorage("local");
  return readAccessTokenFrom(local);
};

export const getStoredRefreshToken = () => {
  const active = getActiveAuthStorage();
  return safeGetItem(active, "refreshToken");
};

export const getStoredUser = () => {
  const active = getActiveAuthStorage();
  const raw = safeGetItem(active, "user");
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
};

export const setStoredTokens = ({ accessToken, refreshToken }, remember) => {
  const session = safeGetStorage("session");
  const local = safeGetStorage("local");

  const usePersistent =
    typeof remember === "boolean" ? remember : isPersistentSession();
  const target = usePersistent ? local || session : session || local;
  const other = target === local ? session : local;

  // Never duplicate auth tokens across both storage mechanisms.
  clearStorageAuthKeys(other);

  if (!target) return;

  if (accessToken) {
    safeSetItem(target, "token", accessToken);
    safeSetItem(target, "accessToken", accessToken);
    safeRemoveItem(target, "jwt");
    safeRemoveItem(target, "authToken");
  }

  if (refreshToken) {
    safeSetItem(target, "refreshToken", refreshToken);
  }
};

export const setStoredUser = (user) => {
  if (!user || typeof user !== "object") return;
  const active = getActiveAuthStorage();
  if (!active) return;
  safeSetItem(active, "user", JSON.stringify(user));
};

export const AUTH_SYNC_CHANNEL = "cwm_auth_sync";
export const TAB_SYNC_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const broadcastAuthSync = (type) => {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(AUTH_SYNC_CHANNEL);
    channel.postMessage({ type, senderId: TAB_SYNC_ID, timestamp: Date.now() });
    channel.close();
  } catch {
    // Ignore environments where BroadcastChannel is unavailable or restricted.
  }
};

export const setAuthSession = ({ accessToken, refreshToken, user }, remember = false) => {
  const session = safeGetStorage("session");
  const local = safeGetStorage("local");
  clearStorageAuthKeys(session);
  clearStorageAuthKeys(local);

  setStoredTokens({ accessToken, refreshToken }, Boolean(remember));
  if (user) {
    setStoredUser(user);
  }
  broadcastAuthSync("SESSION_REPLACED");
};

export const clearSessionAuthStorage = () => {
  clearStorageAuthKeys(safeGetStorage("session"));
};

export const clearAuthStorage = ({ broadcast = true } = {}) => {
  clearStorageAuthKeys(safeGetStorage("local"));
  clearStorageAuthKeys(safeGetStorage("session"));
  if (broadcast) {
    broadcastAuthSync("AUTH_CLEARED");
  }
};
