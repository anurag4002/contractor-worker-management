import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import subscriptionService from "../services/subscription.service";
import {
  DEFAULT_PLAN_CODE,
  normalizePlansResponse,
  selectPlanByCode,
} from "../utils/subscriptionPricing";

const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedPlans = null;
let cachedAt = 0;
let inFlightPromise = null;
let cacheEpoch = 0;

export const clearSubscriptionPlansCache = () => {
  cachedPlans = null;
  cachedAt = 0;
  inFlightPromise = null;
  cacheEpoch += 1;
};

const isCacheFresh = () =>
  Array.isArray(cachedPlans) &&
  cachedPlans.length > 0 &&
  Date.now() - cachedAt < CACHE_TTL_MS;

const loadPublicPlans = async ({ force = false } = {}) => {
  if (!force && isCacheFresh()) {
    return cachedPlans;
  }

  if (!force && inFlightPromise) {
    return inFlightPromise;
  }

  const epochAtStart = cacheEpoch;

  const requestPromise = (async () => {
    const raw = await subscriptionService.getPlans();
    const normalized = normalizePlansResponse(raw);

    if (epochAtStart === cacheEpoch && normalized.length > 0) {
      cachedPlans = normalized;
      cachedAt = Date.now();
    } else if (epochAtStart === cacheEpoch && normalized.length === 0) {
      cachedPlans = null;
      cachedAt = 0;
    }

    return normalized;
  })();

  if (!force) {
    inFlightPromise = requestPromise;
  }

  try {
    return await requestPromise;
  } finally {
    if (inFlightPromise === requestPromise) {
      inFlightPromise = null;
    }
  }
};

/**
 * Fetch, normalize, cache, and select public subscription plans safely.
 */
export const useSubscriptionPlans = ({
  preferredPlanCode = DEFAULT_PLAN_CODE,
  strictPlanCode = false,
  enabled = true,
} = {}) => {
  const [plans, setPlans] = useState(() => (enabled && isCacheFresh() ? cachedPlans : []));
  const [loading, setLoading] = useState(() => Boolean(enabled && !isCacheFresh()));
  const [error, setError] = useState(null);
  const [hasLoaded, setHasLoaded] = useState(() => Boolean(enabled && isCacheFresh()));

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let cancelled = false;
    const requestId = ++requestIdRef.current;

    loadPublicPlans({ force: false })
      .then((normalized) => {
        if (cancelled || !mountedRef.current || requestId !== requestIdRef.current) return;
        setPlans(normalized);
        setError(null);
        setHasLoaded(true);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || !mountedRef.current || requestId !== requestIdRef.current) return;
        setPlans([]);
        setError(err);
        setHasLoaded(true);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const retry = useCallback(async ({ silent = false } = {}) => {
    if (!enabled) return [];
    clearSubscriptionPlansCache();
    const requestId = ++requestIdRef.current;
    if (!silent) {
      setLoading(true);
    }
    setError(null);

    try {
      const normalized = await loadPublicPlans({ force: true });
      if (!mountedRef.current || requestId !== requestIdRef.current) return normalized;
      setPlans(normalized);
      setHasLoaded(true);
      return normalized;
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return [];
      if (!silent) {
        setPlans([]);
        setError(err);
        setHasLoaded(true);
      }
      return [];
    } finally {
      if (!silent && mountedRef.current && requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [enabled]);

  const plan = useMemo(
    () =>
      selectPlanByCode(plans, preferredPlanCode, {
        allowFallback: !strictPlanCode,
      }),
    [plans, preferredPlanCode, strictPlanCode]
  );

  const effectiveLoading = enabled ? loading : false;
  const isEmpty = Boolean(enabled && hasLoaded && !effectiveLoading && !error && plans.length === 0);
  const isUnknownPlan = Boolean(
    enabled && hasLoaded && !effectiveLoading && !error && plans.length > 0 && strictPlanCode && !plan
  );
  const isUnavailable = Boolean(
    enabled &&
    hasLoaded &&
    !effectiveLoading &&
    (error || isEmpty || isUnknownPlan || !plan || !plan.hasValidPricing)
  );

  return {
    plans,
    plan,
    loading: effectiveLoading,
    error,
    isEmpty,
    isUnknownPlan,
    isUnavailable,
    retry,
  };
};

export default useSubscriptionPlans;
