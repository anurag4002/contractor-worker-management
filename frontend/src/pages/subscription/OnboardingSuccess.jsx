import { Navigate, useNavigate } from "react-router-dom";
import { FiAlertCircle, FiArrowRight, FiCheck, FiClock, FiCreditCard, FiRefreshCw } from "react-icons/fi";

import { useAuth } from "../../context/AuthContext";
import { useSubscription } from "../../context/SubscriptionContext";
import { useSubscriptionPlans } from "../../hooks/useSubscriptionPlans";
import {
  SUBSCRIPTION_STATUS,
  getBillingCycleLabel,
  getBillingCyclePeriod,
} from "../../constants/subscription";
import {
  extractSubscriptionPricing,
  formatCurrency,
} from "../../utils/subscriptionPricing";
import Loader from "../../components/ui/Loader";
import ErrorState from "../../components/ui/ErrorState";

import {
  PageWrapper,
  SuccessCard,
  SuccessIcon,
  SuccessTitle,
  SuccessMessage,
  PlanSummary,
  PlanRow,
  PlanLabel,
  PlanValue,
  CTAButton,
  SecondaryButton,
  SecondaryLink,
} from "./OnboardingSuccess.style";

const formatVerifiedDate = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const getVerifiedTrialDays = (subscription) => {
  if (!subscription) return null;

  if (
    typeof subscription.trialDays === "number" &&
    Number.isFinite(subscription.trialDays) &&
    subscription.trialDays > 0
  ) {
    return Math.floor(subscription.trialDays);
  }

  if (subscription.trialStart && subscription.trialEnd) {
    const start = new Date(subscription.trialStart);
    const end = new Date(subscription.trialEnd);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end > start) {
      return Math.max(1, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
    }
  }

  return null;
};

const OnboardingSuccess = () => {
  const navigate = useNavigate();
  const { loading: authLoading, isAuthenticated } = useAuth();
  const {
    subscription,
    loading: subLoading,
    error: subError,
    refreshSubscription,
    isTrialExpired,
    isSuperAdmin,
  } = useSubscription();

  const {
    plans,
    loading: plansLoading,
  } = useSubscriptionPlans({
    enabled: Boolean(isAuthenticated && !isSuperAdmin && subscription),
  });

  if (authLoading || subLoading) {
    return (
      <PageWrapper as="main">
        <SuccessCard>
          <Loader text="Verifying your subscription status..." />
        </SuccessCard>
      </PageWrapper>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (isSuperAdmin) {
    return <Navigate to="/super-admin/dashboard" replace />;
  }

  if (subError && !subscription) {
    return (
      <PageWrapper as="main">
        <SuccessCard>
          <ErrorState
            message="We could not verify your subscription status right now. Please try again."
            onRetry={refreshSubscription}
          />
        </SuccessCard>
      </PageWrapper>
    );
  }

  if (!subscription) {
    return <Navigate to="/onboarding/payment" replace />;
  }

  const normalizedStatus = typeof subscription.status === "string"
    ? subscription.status.trim().toUpperCase()
    : "";
  const paymentStatus = typeof (subscription.lastPaymentStatus ?? subscription.paymentStatus) === "string"
    ? (subscription.lastPaymentStatus ?? subscription.paymentStatus).trim().toUpperCase()
    : "";

  if (
    normalizedStatus === SUBSCRIPTION_STATUS.EXPIRED ||
    normalizedStatus === SUBSCRIPTION_STATUS.CANCELLED ||
    normalizedStatus === SUBSCRIPTION_STATUS.SUSPENDED ||
    isTrialExpired()
  ) {
    return <Navigate to="/subscription" replace />;
  }

  if (
    normalizedStatus === SUBSCRIPTION_STATUS.PAYMENT_FAILED ||
    paymentStatus === "FAILED"
  ) {
    return (
      <PageWrapper as="main">
        <SuccessCard role="alert">
          <SuccessIcon $tone="danger">
            <FiAlertCircle aria-hidden="true" />
          </SuccessIcon>
          <SuccessTitle>Payment Could Not Be Confirmed</SuccessTitle>
          <SuccessMessage>
            Your recent subscription payment did not succeed. Please complete payment to activate your subscription.
          </SuccessMessage>
          <CTAButton
            type="button"
            onClick={() => navigate("/onboarding/payment", { replace: true })}
          >
            <FiCreditCard aria-hidden="true" /> Retry payment
          </CTAButton>
          <SecondaryLink to="/subscription">View subscription details</SecondaryLink>
        </SuccessCard>
      </PageWrapper>
    );
  }

  if (
    normalizedStatus === "PENDING" ||
    (normalizedStatus !== SUBSCRIPTION_STATUS.ACTIVE && paymentStatus === "PENDING")
  ) {
    return (
      <PageWrapper as="main">
        <SuccessCard role="status" aria-live="polite">
          <SuccessIcon $tone="warning">
            <FiClock aria-hidden="true" />
          </SuccessIcon>
          <SuccessTitle>Payment Pending Confirmation</SuccessTitle>
          <SuccessMessage>
            Your payment has not been confirmed by the server yet. Refresh to check the latest status or complete payment.
          </SuccessMessage>
          <CTAButton type="button" onClick={refreshSubscription}>
            <FiRefreshCw aria-hidden="true" /> Refresh status
          </CTAButton>
          <SecondaryButton
            type="button"
            onClick={() => navigate("/onboarding/payment", { replace: true })}
          >
            Complete payment
          </SecondaryButton>
          <SecondaryLink to="/subscription">Manage subscription</SecondaryLink>
        </SuccessCard>
      </PageWrapper>
    );
  }

  const isConfirmedActive = normalizedStatus === SUBSCRIPTION_STATUS.ACTIVE;
  const isConfirmedTrial = normalizedStatus === SUBSCRIPTION_STATUS.TRIAL;

  if (!isConfirmedActive && !isConfirmedTrial) {
    return <Navigate to="/onboarding/payment" replace />;
  }

  const pricing = extractSubscriptionPricing(subscription, plans);
  const planName = pricing.planName || "Contractor Pro";
  const billingCycle = pricing.billingCycle;
  const verifiedTrialDays = isConfirmedTrial ? getVerifiedTrialDays(subscription) : null;
  const verifiedTrialEnd = isConfirmedTrial ? formatVerifiedDate(subscription.trialEnd) : null;
  const verifiedStartDate = isConfirmedActive ? formatVerifiedDate(subscription.startDate) : null;
  const verifiedEndDate = isConfirmedActive ? formatVerifiedDate(subscription.endDate) : null;

  const formattedAmount = pricing.amount !== null
    ? `${formatCurrency(pricing.amount, pricing.currency)}/${getBillingCyclePeriod(billingCycle)}`
    : plansLoading && !pricing.isHistoricalPrice
      ? "Loading..."
      : "Unavailable";

  const title = `Welcome to ${planName}!`;
  const message = isConfirmedActive
    ? "Your subscription is active. You now have full access to all features."
    : verifiedTrialDays !== null
      ? `Your ${verifiedTrialDays}-day free trial has started. You now have full access to all features.`
      : "Your free trial is active. You now have full access to all features.";

  return (
    <PageWrapper as="main">
      <SuccessCard>
        <SuccessIcon>
          <FiCheck aria-hidden="true" />
        </SuccessIcon>

        <SuccessTitle>{title}</SuccessTitle>
        <SuccessMessage>{message}</SuccessMessage>

        <PlanSummary>
          <PlanRow>
            <PlanLabel>Plan</PlanLabel>
            <PlanValue>{planName}</PlanValue>
          </PlanRow>
          {billingCycle && (
            <PlanRow>
              <PlanLabel>Billing Cycle</PlanLabel>
              <PlanValue>{getBillingCycleLabel(billingCycle)}</PlanValue>
            </PlanRow>
          )}
          {billingCycle && (
            <PlanRow>
              <PlanLabel>Subscription Price</PlanLabel>
              <PlanValue>{formattedAmount}</PlanValue>
            </PlanRow>
          )}
          {!billingCycle && pricing.monthlyPrice !== null && (
            <PlanRow>
              <PlanLabel>Monthly Price</PlanLabel>
              <PlanValue>{formatCurrency(pricing.monthlyPrice, pricing.currency)}/month</PlanValue>
            </PlanRow>
          )}
          {!billingCycle && pricing.yearlyPrice !== null && (
            <PlanRow>
              <PlanLabel>Yearly Price</PlanLabel>
              <PlanValue>{formatCurrency(pricing.yearlyPrice, pricing.currency)}/year</PlanValue>
            </PlanRow>
          )}
          {verifiedTrialDays !== null && (
            <PlanRow>
              <PlanLabel>Trial Duration</PlanLabel>
              <PlanValue>{verifiedTrialDays} days</PlanValue>
            </PlanRow>
          )}
          {verifiedTrialEnd && (
            <PlanRow>
              <PlanLabel>Trial Ends</PlanLabel>
              <PlanValue>{verifiedTrialEnd}</PlanValue>
            </PlanRow>
          )}
          {verifiedStartDate && (
            <PlanRow>
              <PlanLabel>Start Date</PlanLabel>
              <PlanValue>{verifiedStartDate}</PlanValue>
            </PlanRow>
          )}
          {verifiedEndDate && (
            <PlanRow>
              <PlanLabel>Renews On</PlanLabel>
              <PlanValue>{verifiedEndDate}</PlanValue>
            </PlanRow>
          )}
        </PlanSummary>

        <CTAButton
          type="button"
          onClick={() => navigate("/dashboard", { replace: true })}
        >
          Go to dashboard <FiArrowRight aria-hidden="true" />
        </CTAButton>

        <SecondaryLink to="/subscription">Manage subscription</SecondaryLink>
      </SuccessCard>
    </PageWrapper>
  );
};

export default OnboardingSuccess;
