import { BILLING_CYCLE } from "../constants/subscription.js";

export const DEFAULT_PLAN_CODE = "CONTRACTOR_PRO";

const VALID_BILLING_CYCLES = new Set([BILLING_CYCLE.MONTHLY, BILLING_CYCLE.YEARLY]);

/**
 * Round a currency value to 2 decimal places consistently.
 */
export const roundCurrency = (value) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round((value + Number.EPSILON) * 100) / 100;
};

/**
 * Parse a non-negative finite numeric price. Returns null for missing or malformed inputs.
 */
export const parseValidPrice = (value) => {
  if (value === null || value === undefined || typeof value === "boolean") {
    return null;
  }
  if (typeof value === "string" && value.trim() === "") {
    return null;
  }
  if (typeof value === "object") {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return roundCurrency(num);
};

/**
 * Normalize a 3-letter ISO 4217 currency code, falling back to INR.
 */
export const normalizeCurrencyCode = (currency) => {
  if (typeof currency !== "string") return "INR";
  const upper = currency.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(upper) ? upper : "INR";
};

/**
 * Format a numeric price using Intl.NumberFormat with backend currency.
 */
export const formatCurrency = (amount, currency = "INR") => {
  const num = parseValidPrice(amount);
  if (num === null) return "—";

  const resolvedCurrency = normalizeCurrencyCode(currency);
  const hasDecimals = Math.round(num * 100) % 100 !== 0;

  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: resolvedCurrency,
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(num);
  }
};

/**
 * Normalize a single subscription plan from public or admin API responses.
 */
export const normalizePlan = (rawPlan) => {
  if (!rawPlan || typeof rawPlan !== "object" || Array.isArray(rawPlan)) {
    return null;
  }

  const status = typeof rawPlan.status === "string"
    ? rawPlan.status.trim().toUpperCase()
    : "ACTIVE";

  if (status === "INACTIVE" || rawPlan.isDeleted === true) {
    return null;
  }

  const id = rawPlan.id || rawPlan._id || null;
  const code = typeof rawPlan.code === "string" ? rawPlan.code.trim().toUpperCase() : "";
  const name = typeof rawPlan.name === "string" ? rawPlan.name.trim() : "";

  if (!id && !code && !name) {
    return null;
  }

  const monthlyPrice = parseValidPrice(
    rawPlan.monthlyPrice !== undefined ? rawPlan.monthlyPrice : rawPlan.pricing?.monthly
  );
  const yearlyPrice = parseValidPrice(
    rawPlan.yearlyPrice !== undefined
      ? rawPlan.yearlyPrice
      : rawPlan.annualPrice !== undefined
        ? rawPlan.annualPrice
        : rawPlan.pricing?.annual !== undefined
          ? rawPlan.pricing.annual
          : rawPlan.pricing?.yearly
  );

  const rawCycles = Array.isArray(rawPlan.availableBillingCycles)
    ? rawPlan.availableBillingCycles
    : Array.isArray(rawPlan.billingCycles)
      ? rawPlan.billingCycles
      : null;

  let availableBillingCycles;
  if (rawCycles) {
    availableBillingCycles = rawCycles
      .map((c) => (typeof c === "string" ? c.trim().toUpperCase() : ""))
      .filter((c) => {
        if (!VALID_BILLING_CYCLES.has(c)) return false;
        return c === BILLING_CYCLE.MONTHLY ? monthlyPrice !== null : yearlyPrice !== null;
      });
  } else {
    availableBillingCycles = [];
    if (monthlyPrice !== null) availableBillingCycles.push(BILLING_CYCLE.MONTHLY);
    if (yearlyPrice !== null) availableBillingCycles.push(BILLING_CYCLE.YEARLY);
  }

  const rawTrialDays = rawPlan.trialDays ?? rawPlan.trialDurationDays;
  const parsedTrialDays =
    rawTrialDays !== null &&
    rawTrialDays !== undefined &&
    rawTrialDays !== "" &&
    typeof rawTrialDays !== "boolean" &&
    Number.isFinite(Number(rawTrialDays)) &&
    Number(rawTrialDays) > 0
      ? Math.floor(Number(rawTrialDays))
      : null;

  const features = Array.isArray(rawPlan.features)
    ? rawPlan.features
        .filter((f) => typeof f === "string" && f.trim() !== "")
        .map((f) => f.trim())
    : [];

  return {
    id: id ? String(id) : code || name,
    name: name || code || "Subscription Plan",
    code,
    description: typeof rawPlan.description === "string" ? rawPlan.description.trim() : "",
    monthlyPrice,
    yearlyPrice,
    currency: normalizeCurrencyCode(rawPlan.currency),
    trialDays: parsedTrialDays,
    features,
    limits: rawPlan.limits && typeof rawPlan.limits === "object" ? rawPlan.limits : {},
    status,
    availableBillingCycles,
    hasValidMonthlyPrice: monthlyPrice !== null,
    hasValidYearlyPrice: yearlyPrice !== null,
    hasValidPricing: monthlyPrice !== null || yearlyPrice !== null,
  };
};

/**
 * Normalize an API payload of public subscription plans into an array of valid active plans.
 */
export const normalizePlansResponse = (payload) => {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.plans)
      ? payload.plans
      : Array.isArray(payload?.data)
        ? payload.data
        : [];

  return list.map(normalizePlan).filter(Boolean);
};

/**
 * Deterministically select a plan by stable code instead of blindly taking index 0.
 */
export const selectPlanByCode = (
  plans,
  preferredCode = DEFAULT_PLAN_CODE,
  { allowFallback = true } = {}
) => {
  if (!Array.isArray(plans) || plans.length === 0) {
    return null;
  }

  const normalizedCode =
    typeof preferredCode === "string" && preferredCode.trim()
      ? preferredCode.trim().toUpperCase()
      : "";

  if (normalizedCode) {
    const exactMatch = plans.find((p) => p.code === normalizedCode && p.hasValidPricing);
    if (exactMatch) return exactMatch;

    const codeMatch = plans.find((p) => p.code === normalizedCode);
    if (codeMatch) return codeMatch;

    if (!allowFallback) {
      return null;
    }
  }

  return plans.find((p) => p.hasValidPricing) || plans[0] || null;
};

/**
 * Get the verified price for a specific billing cycle on a normalized plan.
 */
export const getPriceForCycle = (plan, billingCycle) => {
  if (!plan) return null;
  const cycle = billingCycle === BILLING_CYCLE.YEARLY
    ? BILLING_CYCLE.YEARLY
    : BILLING_CYCLE.MONTHLY;

  if (
    Array.isArray(plan.availableBillingCycles) &&
    plan.availableBillingCycles.length > 0 &&
    !plan.availableBillingCycles.includes(cycle)
  ) {
    return null;
  }

  return cycle === BILLING_CYCLE.YEARLY ? plan.yearlyPrice : plan.monthlyPrice;
};

/**
 * Dynamically calculate annual savings, percentage, and effective monthly cost from verified API values.
 */
export const calculatePricingMetrics = (monthlyPrice, yearlyPrice) => {
  const monthly = parseValidPrice(monthlyPrice);
  const yearly = parseValidPrice(yearlyPrice);

  const annualEquivalent = monthly !== null ? roundCurrency(monthly * 12) : null;
  const effectiveMonthlyCost = yearly !== null ? roundCurrency(yearly / 12) : null;
  const rawSavings =
    annualEquivalent !== null && yearly !== null
      ? roundCurrency(annualEquivalent - yearly)
      : null;

  const hasSavings = Boolean(
    monthly !== null &&
    monthly > 0 &&
    yearly !== null &&
    rawSavings !== null &&
    rawSavings > 0
  );

  const annualSavings = hasSavings ? rawSavings : 0;
  const savingsPercentage =
    hasSavings && annualEquivalent > 0
      ? roundCurrency((rawSavings / annualEquivalent) * 100)
      : 0;

  return {
    monthlyPrice: monthly,
    yearlyPrice: yearly,
    annualEquivalent,
    effectiveMonthlyCost,
    annualSavings,
    savingsPercentage,
    hasSavings,
  };
};

const formatPlanCodeFallback = (code) => {
  if (!code || typeof code !== "string") return "Subscription Plan";
  if (code.toUpperCase() === "CONTRACTOR_PRO") return "Contractor Pro";
  return code
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
};

/**
 * Check whether a backend payment order's amount or currency differs from the price displayed to the customer.
 */
export const hasOrderPriceMismatch = (order, displayedPrice, displayedCurrency = "INR") => {
  if (!order || typeof order !== "object") return true;
  const orderAmount = parseValidPrice(order.amount);
  const expectedAmount = parseValidPrice(displayedPrice);
  if (orderAmount === null || expectedAmount === null) return true;
  if (Math.abs(orderAmount - expectedAmount) > 0.001) return true;
  if (
    typeof order.currency === "string" &&
    order.currency.trim() !== "" &&
    order.currency.trim().toUpperCase() !== normalizeCurrencyCode(displayedCurrency)
  ) {
    return true;
  }
  return false;
};

/**
 * Refresh public pricing silently before creating a payment order and build a user confirmation
 * message if the server catalog changed since the displayed price was cached.
 */
export const verifyCheckoutCatalogPricing = async ({
  retryPlans,
  planCode = DEFAULT_PLAN_CODE,
  strictPlanCode = false,
  billingCycle,
  displayedPrice,
  displayedCurrency = "INR",
}) => {
  const refreshedPlans = await retryPlans({ silent: true });
  const refreshedPlan = selectPlanByCode(refreshedPlans, planCode, {
    allowFallback: !strictPlanCode,
  });
  const refreshedPrice = getPriceForCycle(refreshedPlan, billingCycle);
  const refreshedCurrency = refreshedPlan?.currency || displayedCurrency;

  if (
    refreshedPrice !== null &&
    hasOrderPriceMismatch(
      { amount: refreshedPrice, currency: refreshedCurrency },
      displayedPrice,
      displayedCurrency
    )
  ) {
    const period = billingCycle === BILLING_CYCLE.YEARLY ? "year" : "month";
    return `Subscription pricing has been updated to ${formatCurrency(refreshedPrice, refreshedCurrency)}/${period}. Please review the updated price and click again to confirm.`;
  }

  return null;
};

/**
 * Resolve authenticated user's actual subscription pricing, preserving historical payment amounts
 * stored on the subscription before falling back to current public catalog pricing.
 */
export const extractSubscriptionPricing = (subscription, publicPlans = []) => {
  if (!subscription || typeof subscription !== "object") {
    return {
      planCode: "",
      planName: "",
      billingCycle: null,
      amount: null,
      monthlyPrice: null,
      yearlyPrice: null,
      currency: "INR",
      isHistoricalPrice: false,
    };
  }

  const rawPlan = subscription.plan;
  const planCode =
    typeof rawPlan === "string"
      ? rawPlan.trim().toUpperCase()
      : typeof rawPlan?.code === "string"
        ? rawPlan.code.trim().toUpperCase()
        : typeof subscription.planCode === "string"
          ? subscription.planCode.trim().toUpperCase()
          : "";

  const matchedPublicPlan = planCode
    ? selectPlanByCode(publicPlans, planCode, { allowFallback: false })
    : null;

  const planName =
    (typeof subscription.planName === "string" && subscription.planName.trim()) ||
    (typeof rawPlan?.name === "string" && rawPlan.name.trim()) ||
    matchedPublicPlan?.name ||
    formatPlanCodeFallback(planCode);

  const rawCycle =
    typeof subscription.billingCycle === "string"
      ? subscription.billingCycle.trim().toUpperCase()
      : "";
  const billingCycle = VALID_BILLING_CYCLES.has(rawCycle) ? rawCycle : null;

  const subMonthly = parseValidPrice(
    subscription.monthlyPrice ??
    rawPlan?.monthlyPrice ??
    rawPlan?.pricing?.monthly
  );
  const subYearly = parseValidPrice(
    subscription.yearlyPrice ??
    subscription.annualPrice ??
    rawPlan?.yearlyPrice ??
    rawPlan?.annualPrice ??
    rawPlan?.pricing?.annual ??
    rawPlan?.pricing?.yearly
  );

  const historicalAmount = parseValidPrice(
    subscription.amount ??
    subscription.price ??
    (subscription.status === "ACTIVE" || subscription.lastPaymentStatus === "COMPLETED"
      ? subscription.lastPaymentAmount
      : null)
  );

  const currency = normalizeCurrencyCode(
    subscription.currency || rawPlan?.currency || matchedPublicPlan?.currency
  );

  let amount = null;
  let isHistoricalPrice = false;

  if (historicalAmount !== null) {
    amount = historicalAmount;
    isHistoricalPrice = true;
  } else if (billingCycle === BILLING_CYCLE.YEARLY && subYearly !== null) {
    amount = subYearly;
    isHistoricalPrice = true;
  } else if (billingCycle === BILLING_CYCLE.MONTHLY && subMonthly !== null) {
    amount = subMonthly;
    isHistoricalPrice = true;
  } else if (billingCycle && matchedPublicPlan) {
    amount = getPriceForCycle(matchedPublicPlan, billingCycle);
  }

  return {
    planCode,
    planName,
    billingCycle,
    amount,
    monthlyPrice: subMonthly ?? matchedPublicPlan?.monthlyPrice ?? null,
    yearlyPrice: subYearly ?? matchedPublicPlan?.yearlyPrice ?? null,
    currency,
    isHistoricalPrice,
  };
};
