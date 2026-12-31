const ACCESS_TOKEN_KEYS = ["token", "accessToken", "jwt", "authToken"];
const AUTH_KEYS = [...ACCESS_TOKEN_KEYS, "refreshToken", "user"];

let authSessionEpoch = 0;
let lastLocalMutationAt = 0;

export const bumpAuthSessionEpoch = (recordLocalMutation = true) => {
  authSessionEpoch += 1;
  if (recordLocalMutation) {
    lastLocalMutationAt = Date.now();
  }
  return authSessionEpoch;
};

export const getAuthSessionEpoch = () => authSessionEpoch;
export const getLastLocalMutationAt = () => lastLocalMutationAt;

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
 * Tab-scoped sessionStorage takes precedence over localStorage if present.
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

const getTokenFingerprint = (token) => {
  if (typeof token !== "string" || !token) return null;
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
};

export const getAuthSessionSnapshot = () => ({
  epoch: authSessionEpoch,
  accessTokenId: getTokenFingerprint(getStoredAccessToken()),
  refreshTokenId: getTokenFingerprint(getStoredRefreshToken()),
  isPersistent: isPersistentSession(),
});

export const isSessionStillCurrent = (snapshot) => {
  if (!snapshot) return false;
  if (!snapshot.accessTokenId && !snapshot.refreshTokenId) return false;
  if (snapshot.epoch !== authSessionEpoch) return false;
  const currentAccessId = getTokenFingerprint(getStoredAccessToken());
  const currentRefreshId = getTokenFingerprint(getStoredRefreshToken());
  if (snapshot.accessTokenId && currentAccessId !== snapshot.accessTokenId) {
    return false;
  }
  if (snapshot.refreshTokenId && currentRefreshId !== snapshot.refreshTokenId) {
    return false;
  }
  if (Boolean(snapshot.isPersistent) !== isPersistentSession()) {
    return false;
  }
  return Boolean(currentAccessId || currentRefreshId);
};

/**
 * Strictly writes tokens to the requested storage without silent fallback:
 * - remember === false -> sessionStorage ONLY (never localStorage)
 * - remember === true  -> localStorage ONLY (never sessionStorage)
 */
export const setStoredTokens = ({ accessToken, refreshToken }, remember) => {
  const session = safeGetStorage("session");
  const local = safeGetStorage("local");

  const usePersistent =
    typeof remember === "boolean" ? remember : isPersistentSession();
  const target = usePersistent ? local : session;
  const other = usePersistent ? session : local;

  clearStorageAuthKeys(other);

  if (!target) {
    return { ok: false, error: "STORAGE_UNAVAILABLE" };
  }

  let ok = true;
  if (accessToken) {
    ok =
      safeSetItem(target, "token", accessToken) &&
      safeSetItem(target, "accessToken", accessToken);
    safeRemoveItem(target, "jwt");
    safeRemoveItem(target, "authToken");
  }

  if (ok && refreshToken) {
    ok = safeSetItem(target, "refreshToken", refreshToken);
  }

  if (!ok) {
    clearStorageAuthKeys(target);
    return { ok: false, error: "STORAGE_WRITE_FAILED" };
  }

  return { ok: true };
};

export const setStoredUser = (user) => {
  if (!user || typeof user !== "object") return { ok: false };
  const active = getActiveAuthStorage();
  if (!active) return { ok: false, error: "STORAGE_UNAVAILABLE" };
  const ok = safeSetItem(active, "user", JSON.stringify(user));
  return { ok };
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
  bumpAuthSessionEpoch();

  const tokenWrite = setStoredTokens({ accessToken, refreshToken }, Boolean(remember));
  if (!tokenWrite.ok) {
    return tokenWrite;
  }

  if (user) {
    const target = remember ? local : session;
    const userOk = safeSetItem(target, "user", JSON.stringify(user));
    if (!userOk) {
      clearStorageAuthKeys(target);
      return { ok: false, error: "STORAGE_WRITE_FAILED" };
    }
  }

  broadcastAuthSync("SESSION_REPLACED");
  return { ok: true };
};

export const clearSessionAuthStorage = () => {
  clearStorageAuthKeys(safeGetStorage("session"));
  bumpAuthSessionEpoch();
};

export const clearAuthStorage = ({ broadcast = true } = {}) => {
  clearStorageAuthKeys(safeGetStorage("local"));
  clearStorageAuthKeys(safeGetStorage("session"));
  bumpAuthSessionEpoch();
  if (broadcast) {
    broadcastAuthSync("AUTH_CLEARED");
  }
};
