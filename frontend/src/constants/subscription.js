export const BILLING_CYCLE = {
  MONTHLY: "MONTHLY",
  YEARLY: "YEARLY",
};

export const SUBSCRIPTION_STATUS = {
  TRIAL: "TRIAL",
  ACTIVE: "ACTIVE",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  GRACE_PERIOD: "GRACE_PERIOD",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
  SUSPENDED: "SUSPENDED",
};

export const PLAN = {
  name: "Contractor Pro",
  code: "CONTRACTOR_PRO",
  monthlyPrice: 2000,
  yearlyPrice: 22999,
  currency: "INR",
  trialDays: 7,
  features: [
    "Unlimited Workers",
    "Unlimited Sites",
    "Unlimited Admins",
    "Attendance",
    "Payroll",
    "Reports",
    "Advanced Reports",
    "Priority Support",
  ],
};

export const formatPrice = (amount, currency = "INR") => {
  if (amount === null || amount === undefined || amount === "" || typeof amount === "boolean") {
    return "—";
  }
  const num = Number(amount);
  if (!Number.isFinite(num) || num < 0) {
    return "—";
  }
  const hasDecimals = Math.round(num * 100) % 100 !== 0;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: typeof currency === "string" && /^[A-Z]{3}$/.test(currency.trim().toUpperCase())
        ? currency.trim().toUpperCase()
        : "INR",
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `₹${num.toLocaleString("en-IN")}`;
  }
};

export const getBillingCycleLabel = (cycle) => {
  return cycle === BILLING_CYCLE.YEARLY ? "Yearly" : "Monthly";
};

export const getBillingCyclePeriod = (cycle) => {
  return cycle === BILLING_CYCLE.YEARLY ? "year" : "month";
};
