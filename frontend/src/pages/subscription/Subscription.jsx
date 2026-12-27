import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  FiCheck,
  FiCreditCard,
  FiShield,
  FiRefreshCw,
} from "react-icons/fi";

import { useSubscription } from "../../context/SubscriptionContext";
import { useAuth } from "../../context/AuthContext";
import { useSubscriptionPlans } from "../../hooks/useSubscriptionPlans";
import { PLAN as FALLBACK_PLAN_META } from "../../constants/subscription";
import {
  calculatePricingMetrics,
  extractSubscriptionPricing,
  formatCurrency,
} from "../../utils/subscriptionPricing";

import {
  PageWrapper,
  PageHeader,
  PageTitle,
  PageSubtitle,
  StatusCard,
  StatusBadge,
  StatusTitle,
  StatusDescription,
  StatusDetails,
  StatusDetailRow,
  StatusDetailLabel,
  StatusDetailValue,
  ActionButtons,
  ActionButton,
  ActionButtonSecondary,
  FeaturesCard,
  FeaturesTitle,
  FeaturesList,
  FeatureItem,
  FeatureIcon,
  FeatureText,
  PricingSummary,
  PricingRow,
  PricingLabel,
  PricingValue,
  PricingTotal,
  GuaranteeText,
  GuaranteeIcon,
  RetryButton,
} from "./Subscription.style";

const formatDate = (date) => {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const Subscription = () => {
  const navigate = useNavigate();
  const { subscription, loading, error, refreshSubscription, isExpired, getDaysRemaining, isSuperAdmin } = useSubscription();
  const { isAuthenticated } = useAuth();
  const {
    plans,
    plan: publicPlan,
    loading: plansLoading,
    retry: retryPlans,
  } = useSubscriptionPlans();

  const daysRemaining = getDaysRemaining();

  const isActive = subscription?.status === "ACTIVE";
  const isTrial = subscription?.status === "TRIAL";
  const isExpiredStatus = isExpired();

  const subPricing = extractSubscriptionPricing(subscription, plans);
  const planName = subPricing.planName || publicPlan?.name || FALLBACK_PLAN_META.name;
  const currency = subPricing.currency || publicPlan?.currency || "INR";
  const monthlyPrice = subPricing.monthlyPrice ?? publicPlan?.monthlyPrice ?? null;
  const yearlyPrice = subPricing.yearlyPrice ?? publicPlan?.yearlyPrice ?? null;
  const metrics = calculatePricingMetrics(monthlyPrice, yearlyPrice);
  const features = publicPlan?.features?.length ? publicPlan.features : FALLBACK_PLAN_META.features;

  useEffect(() => {
    if (!isAuthenticated && !loading) {
      navigate("/login", { replace: true });
    }
  }, [isAuthenticated, loading, navigate]);

  if (loading) {
    return (
      <PageWrapper>
        <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "3rem" }}>
          Loading subscription details...
        </div>
      </PageWrapper>
    );
  }

  if (error && !subscription) {
    return (
      <PageWrapper>
        <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "3rem" }}>
          <p>Unable to load subscription details.</p>
          <RetryButton onClick={refreshSubscription}>
            <FiRefreshCw /> Retry
          </RetryButton>
        </div>
      </PageWrapper>
    );
  }

  const handleSubscribe = (cycle) => {
    navigate("/checkout", {
      state: { billingCycle: cycle },
    });
  };

  return (
    <PageWrapper>
      <PageHeader>
        <PageTitle>Subscription</PageTitle>
        <PageSubtitle>
          Manage your {planName} subscription
        </PageSubtitle>
      </PageHeader>

      {isSuperAdmin && (
        <StatusCard>
          <StatusTitle>Super Admin Access</StatusTitle>
          <StatusDescription>
            Super admins have full platform access and are not subject to subscription limits.
          </StatusDescription>
        </StatusCard>
      )}

      {isActive && (
        <StatusCard>
          <StatusBadge success>Active</StatusBadge>
          <StatusTitle>Your subscription is active</StatusTitle>
          <StatusDescription>
            You have full access to all features.
          </StatusDescription>
          <StatusDetails>
            <StatusDetailRow>
              <StatusDetailLabel>Plan</StatusDetailLabel>
              <StatusDetailValue>{planName}</StatusDetailValue>
            </StatusDetailRow>
            <StatusDetailRow>
              <StatusDetailLabel>Billing Cycle</StatusDetailLabel>
              <StatusDetailValue>{subscription.billingCycle || "—"}</StatusDetailValue>
            </StatusDetailRow>
            {subPricing.amount !== null && (
              <StatusDetailRow>
                <StatusDetailLabel>Amount</StatusDetailLabel>
                <StatusDetailValue>
                  {formatCurrency(subPricing.amount, currency)}
                  {subPricing.billingCycle === "YEARLY"
                    ? "/year"
                    : subPricing.billingCycle === "MONTHLY"
                      ? "/month"
                      : ""}
                </StatusDetailValue>
              </StatusDetailRow>
            )}
            <StatusDetailRow>
              <StatusDetailLabel>Start Date</StatusDetailLabel>
              <StatusDetailValue>{formatDate(subscription.startDate)}</StatusDetailValue>
            </StatusDetailRow>
            <StatusDetailRow>
              <StatusDetailLabel>End Date</StatusDetailLabel>
              <StatusDetailValue>{formatDate(subscription.endDate)}</StatusDetailValue>
            </StatusDetailRow>
          </StatusDetails>
        </StatusCard>
      )}

      {isTrial && (
        <StatusCard>
          <StatusBadge warning>Trial</StatusBadge>
          <StatusTitle>7-day free trial</StatusTitle>
          <StatusDescription>
            {daysRemaining > 0
              ? `${daysRemaining} day${daysRemaining !== 1 ? "s" : ""} remaining in your free trial.`
              : "Your free trial is ending soon."}
          </StatusDescription>
          <StatusDetails>
            <StatusDetailRow>
              <StatusDetailLabel>Trial Started</StatusDetailLabel>
              <StatusDetailValue>{formatDate(subscription.trialStart)}</StatusDetailValue>
            </StatusDetailRow>
            <StatusDetailRow>
              <StatusDetailLabel>Trial Ends</StatusDetailLabel>
              <StatusDetailValue>{formatDate(subscription.trialEnd)}</StatusDetailValue>
            </StatusDetailRow>
          </StatusDetails>
          <ActionButtons>
            <ActionButton onClick={() => handleSubscribe("MONTHLY")}>
              <FiCreditCard />
              {monthlyPrice !== null
                ? `Subscribe Monthly — ${formatCurrency(monthlyPrice, currency)}/mo`
                : "Subscribe Monthly"}
            </ActionButton>
            <ActionButtonSecondary onClick={() => handleSubscribe("YEARLY")}>
              {yearlyPrice !== null
                ? `Subscribe Yearly — ${formatCurrency(yearlyPrice, currency)}/yr`
                : "Subscribe Yearly"}
            </ActionButtonSecondary>
          </ActionButtons>
        </StatusCard>
      )}

      {isExpiredStatus && (
        <StatusCard>
          <StatusBadge danger>Expired</StatusBadge>
          <StatusTitle>Your free trial has ended.</StatusTitle>
          <StatusDescription>
            Subscribe now to continue using all features.
          </StatusDescription>
          <ActionButtons>
            <ActionButton onClick={() => handleSubscribe("MONTHLY")}>
              <FiCreditCard />
              {monthlyPrice !== null
                ? `Subscribe Monthly — ${formatCurrency(monthlyPrice, currency)}/mo`
                : "Subscribe Monthly"}
            </ActionButton>
            <ActionButtonSecondary onClick={() => handleSubscribe("YEARLY")}>
              {yearlyPrice !== null
                ? `Subscribe Yearly — ${formatCurrency(yearlyPrice, currency)}/yr`
                : "Subscribe Yearly"}
            </ActionButtonSecondary>
          </ActionButtons>
        </StatusCard>
      )}

      {!subscription && !loading && (
        <StatusCard>
          <StatusBadge>No Subscription</StatusBadge>
          <StatusTitle>Get started with {planName}</StatusTitle>
          <StatusDescription>
            Start your 7-day free trial today.
          </StatusDescription>
          <ActionButtons>
            <ActionButton onClick={() => handleSubscribe("MONTHLY")}>
              <FiCreditCard />
              Start Free Trial
            </ActionButton>
          </ActionButtons>
        </StatusCard>
      )}

      <FeaturesCard>
        <FeaturesTitle>What&apos;s included</FeaturesTitle>
        <FeaturesList>
          {features.map((feature) => (
            <FeatureItem key={feature}>
              <FeatureIcon>
                <FiCheck />
              </FeatureIcon>
              <FeatureText>{feature}</FeatureText>
            </FeatureItem>
          ))}
        </FeaturesList>
      </FeaturesCard>

      <PricingSummary>
        {plansLoading ? (
          <PricingRow>
            <PricingLabel>Pricing</PricingLabel>
            <PricingValue>Loading...</PricingValue>
          </PricingRow>
        ) : monthlyPrice === null && yearlyPrice === null ? (
          <PricingRow>
            <PricingLabel>Pricing unavailable</PricingLabel>
            <RetryButton type="button" onClick={retryPlans}>
              <FiRefreshCw /> Retry
            </RetryButton>
          </PricingRow>
        ) : (
          <>
            {monthlyPrice !== null && (
              <PricingRow>
                <PricingLabel>Monthly</PricingLabel>
                <PricingValue>{formatCurrency(monthlyPrice, currency)}/month</PricingValue>
              </PricingRow>
            )}
            {yearlyPrice !== null && (
              <PricingRow>
                <PricingLabel>Annual</PricingLabel>
                <PricingValue>{formatCurrency(yearlyPrice, currency)}/year</PricingValue>
              </PricingRow>
            )}
            {metrics.hasSavings && (
              <PricingTotal>
                <PricingLabel>Annual savings</PricingLabel>
                <PricingValue style={{ color: "var(--success)" }}>
                  {formatCurrency(metrics.annualSavings, currency)} ({metrics.savingsPercentage}% off)
                </PricingValue>
              </PricingTotal>
            )}
          </>
        )}
      </PricingSummary>

      <GuaranteeText>
        <GuaranteeIcon>
          <FiShield />
        </GuaranteeIcon>
        7-day free trial · Cancel anytime · No hidden charges
      </GuaranteeText>
    </PageWrapper>
  );
};

export default Subscription;
