import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import subscriptionService from "../services/subscription.service";
import { useAuth } from "../context/AuthContext";

const SubscriptionContext = createContext(null);

const normalizeTenantId = (user) => {
  const rawTenant = user?.tenantId ?? user?.tenant ?? null;
  if (!rawTenant) return null;
  if (typeof rawTenant === "object") {
    return rawTenant._id || rawTenant.id || null;
  }
  return String(rawTenant);
};

const normalizeUserId = (user) => {
  const rawId = user?._id || user?.id || null;
  return rawId ? String(rawId) : null;
};

const normalizeRoleCode = (user) => {
  if (!user?.role) return null;
  if (typeof user.role === "string") return user.role;
  return user.role.code || null;
};

const isCanceledError = (err) =>
  err?.code === "ERR_CANCELED" ||
  err?.name === "CanceledError" ||
  err?.name === "AbortError";

export const SubscriptionProvider = ({ children }) => {
  const { user, isAuthenticated, loading: authLoading, sessionEpoch = 0, clearLocalSession } = useAuth();

  const userId = normalizeUserId(user);
  const tenantId = normalizeTenantId(user);
  const roleCode = normalizeRoleCode(user);
  const isSuperAdmin = roleCode === "SUPER_ADMIN";

  const identityKey =
    !authLoading && isAuthenticated && userId
      ? `${sessionEpoch}:${userId}:${tenantId || "no-tenant"}:${roleCode || "no-role"}`
      : null;

  const requiresSubscription = Boolean(identityKey && !isSuperAdmin && tenantId);

  const [subscriptionState, setSubscriptionState] = useState({
    identityKey: null,
    data: null,
    error: null,
  });
  const [refreshing, setRefreshing] = useState(false);

  const activeRequestIdRef = useRef(0);
  const abortControllerRef = useRef(null);
  const inFlightRef = useRef({ identityKey: null, promise: null });
  const latestIdentityRef = useRef(identityKey);
  const resolvedIdentityRef = useRef(null);

  latestIdentityRef.current = identityKey;
  resolvedIdentityRef.current = subscriptionState.identityKey;

  const abortActiveRequest = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightRef.current = { identityKey: null, promise: null };
  }, []);

  const fetchSubscription = useCallback(
    async ({ force = false } = {}) => {
      if (authLoading) return;

      if (!identityKey || isSuperAdmin || !tenantId) {
        abortActiveRequest();
        activeRequestIdRef.current += 1;
        setSubscriptionState({
          identityKey,
          data: null,
          error: null,
        });
        setRefreshing(false);
        return;
      }

      if (
        !force &&
        inFlightRef.current.promise &&
        inFlightRef.current.identityKey === identityKey
      ) {
        return inFlightRef.current.promise;
      }

      abortActiveRequest();

      const requestId = ++activeRequestIdRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const requestIdentity = identityKey;
      const isInitialForIdentity = resolvedIdentityRef.current !== requestIdentity;

      if (!isInitialForIdentity) {
        setRefreshing(true);
      }

      const promise = (async () => {
        try {
          const data = await subscriptionService.getCurrentSubscription({
            signal: controller.signal,
          });

          if (
            controller.signal.aborted ||
            requestId !== activeRequestIdRef.current ||
            latestIdentityRef.current !== requestIdentity
          ) {
            return;
          }

          setSubscriptionState({
            identityKey: requestIdentity,
            data,
            error: null,
          });
        } catch (err) {
          if (
            isCanceledError(err) ||
            controller.signal.aborted ||
            requestId !== activeRequestIdRef.current ||
            latestIdentityRef.current !== requestIdentity
          ) {
            return;
          }

          const status = err?.response?.status;

          if (status === 401 || err?._sessionExpiredHandled) {
            setSubscriptionState({
              identityKey: null,
              data: null,
              error: "Authentication expired. Please log in again.",
            });
            clearLocalSession();
          } else if (status === 403) {
            setSubscriptionState({
              identityKey: requestIdentity,
              data: null,
              error: "You do not have permission to view subscription details.",
            });
          } else if (status === 404) {
            setSubscriptionState({
              identityKey: requestIdentity,
              data: null,
              error: null,
            });
          } else if (!isInitialForIdentity) {
            // Transient background refresh failure preserves last confirmed subscription
            // for the same identity while surfacing the refresh error.
            setSubscriptionState((prev) =>
              prev.identityKey === requestIdentity
                ? { ...prev, error: err }
                : { identityKey: requestIdentity, data: null, error: err }
            );
          } else {
            setSubscriptionState({
              identityKey: requestIdentity,
              data: null,
              error: err,
            });
          }
        } finally {
          if (inFlightRef.current.promise === promise) {
            inFlightRef.current = { identityKey: null, promise: null };
          }
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          if (
            requestId === activeRequestIdRef.current &&
            latestIdentityRef.current === requestIdentity
          ) {
            setRefreshing(false);
          }
        }
      })();

      inFlightRef.current = { identityKey: requestIdentity, promise };
      return promise;
    },
    [
      authLoading,
      identityKey,
      isSuperAdmin,
      tenantId,
      abortActiveRequest,
      clearLocalSession,
    ]
  );

  useEffect(() => {
    fetchSubscription();
  }, [fetchSubscription]);

  useEffect(() => {
    return () => {
      abortActiveRequest();
      activeRequestIdRef.current += 1;
    };
  }, [abortActiveRequest]);

  const refreshSubscription = useCallback(async () => {
    await fetchSubscription({ force: true });
  }, [fetchSubscription]);

  const subscription =
    requiresSubscription && subscriptionState.identityKey === identityKey
      ? subscriptionState.data
      : null;

  const error =
    requiresSubscription && subscriptionState.identityKey === identityKey
      ? subscriptionState.error
      : !identityKey && subscriptionState.identityKey === null
        ? subscriptionState.error
        : null;

  const loading = Boolean(
    authLoading ||
      (requiresSubscription && subscriptionState.identityKey !== identityKey)
  );

  const isTrialActive = useCallback(() => {
    if (!subscription) return false;
    if (subscription.status !== "TRIAL") return false;
    if (!subscription.trialEnd) return false;

    const now = new Date();
    const trialEnd = new Date(subscription.trialEnd);
    return now < trialEnd;
  }, [subscription]);

  const isTrialExpired = useCallback(() => {
    if (!subscription) return false;
    if (subscription.status !== "TRIAL") return false;
    if (!subscription.trialEnd) return false;

    const now = new Date();
    const trialEnd = new Date(subscription.trialEnd);
    return now >= trialEnd;
  }, [subscription]);

  const isExpired = useCallback(() => {
    if (!subscription) return true;
    return (
      subscription.status === "EXPIRED" ||
      subscription.status === "PAYMENT_FAILED" ||
      subscription.status === "SUSPENDED" ||
      subscription.status === "CANCELLED" ||
      isTrialExpired()
    );
  }, [subscription, isTrialExpired]);

  const isActive = useCallback(() => {
    if (!subscription) return false;
    return subscription.status === "ACTIVE" || isTrialActive();
  }, [subscription, isTrialActive]);

  const isPaymentFailed = useCallback(() => {
    if (!subscription) return false;
    return subscription.status === "PAYMENT_FAILED";
  }, [subscription]);

  const isGracePeriod = useCallback(() => {
    if (!subscription) return false;
    return subscription.status === "GRACE_PERIOD";
  }, [subscription]);

  const isSuspended = useCallback(() => {
    if (!subscription) return false;
    return subscription.status === "SUSPENDED";
  }, [subscription]);

  const isCancelled = useCallback(() => {
    if (!subscription) return false;
    return subscription.status === "CANCELLED";
  }, [subscription]);

  const getDaysRemaining = useCallback(() => {
    if (!subscription) return 0;

    if (subscription.status === "TRIAL" && subscription.trialEnd) {
      const now = new Date();
      const trialEnd = new Date(subscription.trialEnd);

      if (now >= trialEnd) {
        return 0;
      }

      const diff = trialEnd - now;
      const days = diff / (1000 * 60 * 60 * 24);
      return Math.max(0, Math.ceil(days));
    }

    if (subscription.endDate) {
      const now = new Date();
      const endDate = new Date(subscription.endDate);

      if (now >= endDate) {
        return 0;
      }

      const diff = endDate - now;
      const days = diff / (1000 * 60 * 60 * 24);
      return Math.max(0, Math.ceil(days));
    }

    return 0;
  }, [subscription]);

  const contextValue = useMemo(
    () => ({
      subscription,
      loading,
      refreshing,
      error,
      refreshSubscription,
      isTrialActive,
      isTrialExpired,
      isExpired,
      isActive,
      isPaymentFailed,
      isGracePeriod,
      isSuspended,
      isCancelled,
      getDaysRemaining,
      isSuperAdmin,
    }),
    [
      subscription,
      loading,
      refreshing,
      error,
      refreshSubscription,
      isTrialActive,
      isTrialExpired,
      isExpired,
      isActive,
      isPaymentFailed,
      isGracePeriod,
      isSuspended,
      isCancelled,
      getDaysRemaining,
      isSuperAdmin,
    ]
  );

  return (
    <SubscriptionContext.Provider value={contextValue}>
      {children}
    </SubscriptionContext.Provider>
  );
};

export const useSubscription = () => {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) {
    throw new Error("useSubscription must be used within a SubscriptionProvider");
  }
  return ctx;
};
