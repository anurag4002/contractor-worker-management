import { useNavigate, useSearchParams } from "react-router-dom";
import { FiAlertCircle, FiCheck, FiCreditCard, FiRefreshCw, FiShield } from "react-icons/fi";

import { useAuth } from "../../context/AuthContext";
import { useSubscriptionPlans } from "../../hooks/useSubscriptionPlans";
import {
  BILLING_CYCLE,
  getBillingCycleLabel,
  getBillingCyclePeriod,
} from "../../constants/subscription";
import {
  DEFAULT_PLAN_CODE,
  calculatePricingMetrics,
  formatCurrency,
  getPriceForCycle,
} from "../../utils/subscriptionPricing";

import {
  PageWrapper,
  PageHeader,
  PageTitle,
  PageSubtitle,
  PlanSelectorBar,
  PlanSelectorOption,
  PricingCard,
  PlanBadge,
  PlanName,
  PlanPrice,
  PlanPriceAmount,
  PlanPricePeriod,
  PlanBillingToggle,
  PlanBillingOption,
  PlanBillingLabel,
  PlanBillingSave,
  EffectiveMonthlyText,
  PlanFeatures,
  PlanFeature,
  PlanFeatureIcon,
  PlanFeatureText,
  SubscribeButton,
  CycleUnavailableNotice,
  PricingErrorCard,
  ErrorTitle,
  ErrorDescription,
  RetryActions,
  RetryButton,
  SecondaryActionButton,
  SkeletonBlock,
  GuaranteeText,
  GuaranteeIcon,
  TrustBadges,
  TrustBadge,
} from "./Pricing.style";

const Pricing = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();

  const cycleParam = searchParams.get("billingCycle")?.toUpperCase();
  const billingCycle =
    cycleParam === BILLING_CYCLE.YEARLY
      ? BILLING_CYCLE.YEARLY
      : BILLING_CYCLE.MONTHLY;

  const requestedPlanCode = searchParams.get("plan")?.trim().toUpperCase() || "";

  const {
    plans,
    plan,
    loading,
    error,
    isEmpty,
    isUnknownPlan,
    isUnavailable,
    retry,
  } = useSubscriptionPlans({
    preferredPlanCode: requestedPlanCode || DEFAULT_PLAN_CODE,
    strictPlanCode: Boolean(requestedPlanCode),
  });

  const handleBillingCycleChange = (nextCycle) => {
    setSearchParams(
      (prev) => {
        if (prev.get("billingCycle")?.toUpperCase() === nextCycle) {
          return prev;
        }
        const next = new URLSearchParams(prev);
        next.set("billingCycle", nextCycle);
        return next;
      },
      { replace: true }
    );
  };

  const handlePlanSelect = (code) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (code && code !== DEFAULT_PLAN_CODE) {
          next.set("plan", code);
        } else {
          next.delete("plan");
        }
        return next;
      },
      { replace: true }
    );
  };

  const handleResetPlanFilter = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("plan");
        return next;
      },
      { replace: true }
    );
  };

  const handleStartTrial = () => {
    const selectedPrice = getPriceForCycle(plan, billingCycle);
    if (!plan || selectedPrice === null) return;

    if (isAuthenticated) {
      navigate("/checkout", {
        state: {
          billingCycle,
          planCode: plan.code,
        },
      });
    } else {
      const nextParams = new URLSearchParams();
      nextParams.set("billingCycle", billingCycle);
      if (plan.code && plan.code !== DEFAULT_PLAN_CODE) {
        nextParams.set("plan", plan.code);
      }
      navigate(`/register?${nextParams.toString()}`);
    }
  };

  if (loading) {
    return (
      <PageWrapper as="main">
        <PageHeader>
          <PageTitle>Simple, transparent pricing</PageTitle>
          <PageSubtitle>
            Everything you need to manage your workforce. No hidden fees.
          </PageSubtitle>
        </PageHeader>

        <PricingCard role="status" aria-live="polite" aria-label="Loading pricing">
          <SkeletonBlock $width="9rem" $height="1.6rem" $radius="999px" />
          <SkeletonBlock $width="12rem" $height="2.75rem" />
          <SkeletonBlock $width="14rem" $height="1rem" />
          <SkeletonBlock $width="100%" $height="11rem" />
          <SkeletonBlock $width="100%" $height="3rem" $radius="0.75rem" />
        </PricingCard>
      </PageWrapper>
    );
  }

  if (isUnavailable) {
    const title = isUnknownPlan
      ? "Requested plan not found"
      : isEmpty
        ? "No subscription plans available"
        : "Pricing temporarily unavailable";

    const description = isUnknownPlan
      ? `The subscription plan "${requestedPlanCode}" is not currently available.`
      : error
        ? "We could not load live subscription pricing right now. Please try again."
        : "Subscription plan pricing is currently unavailable. Please try again shortly.";

    return (
      <PageWrapper as="main">
        <PageHeader>
          <PageTitle>Simple, transparent pricing</PageTitle>
          <PageSubtitle>
            Everything you need to manage your workforce. No hidden fees.
          </PageSubtitle>
        </PageHeader>

        <PricingErrorCard role="alert">
          <FiAlertCircle size={36} color="var(--danger)" aria-hidden="true" />
          <ErrorTitle>{title}</ErrorTitle>
          <ErrorDescription>{description}</ErrorDescription>
          <RetryActions>
            <RetryButton type="button" onClick={retry}>
              <FiRefreshCw aria-hidden="true" />
              Retry
            </RetryButton>
            {isUnknownPlan && (
              <SecondaryActionButton type="button" onClick={handleResetPlanFilter}>
                View Standard Plan
              </SecondaryActionButton>
            )}
          </RetryActions>
        </PricingErrorCard>
      </PageWrapper>
    );
  }

  const currency = plan.currency;
  const metrics = calculatePricingMetrics(plan.monthlyPrice, plan.yearlyPrice);
  const currentPrice = getPriceForCycle(plan, billingCycle);
  const periodLabel = getBillingCyclePeriod(billingCycle);
  const shortPeriodLabel = billingCycle === BILLING_CYCLE.YEARLY ? "yr" : "mo";
  const isCycleAvailable = currentPrice !== null;
  const formattedPrice = isCycleAvailable ? formatCurrency(currentPrice, currency) : "Unavailable";

  const ctaLabel = !isCycleAvailable
    ? `${getBillingCycleLabel(billingCycle)} plan unavailable`
    : isAuthenticated
      ? `Subscribe ${getBillingCycleLabel(billingCycle)} — ${formattedPrice}/${shortPeriodLabel}`
      : `Start 7-day free trial — ${formattedPrice}/${shortPeriodLabel}`;

  return (
    <PageWrapper as="main">
      <PageHeader>
        <PageTitle>Simple, transparent pricing</PageTitle>
        <PageSubtitle>
          Everything you need to manage your workforce. No hidden fees.
        </PageSubtitle>

        {plans.length > 1 && (
          <PlanSelectorBar role="group" aria-label="Available subscription plans">
            {plans.map((item) => (
              <PlanSelectorOption
                key={item.id || item.code}
                type="button"
                $active={item.code === plan.code}
                aria-pressed={item.code === plan.code}
                onClick={() => handlePlanSelect(item.code)}
              >
                {item.name}
              </PlanSelectorOption>
            ))}
          </PlanSelectorBar>
        )}

        <PlanBillingToggle role="group" aria-label="Billing cycle">
          <PlanBillingOption
            type="button"
            $active={billingCycle === BILLING_CYCLE.MONTHLY}
            aria-pressed={billingCycle === BILLING_CYCLE.MONTHLY}
            onClick={() => handleBillingCycleChange(BILLING_CYCLE.MONTHLY)}
          >
            <PlanBillingLabel>Monthly</PlanBillingLabel>
          </PlanBillingOption>
          <PlanBillingOption
            type="button"
            $active={billingCycle === BILLING_CYCLE.YEARLY}
            aria-pressed={billingCycle === BILLING_CYCLE.YEARLY}
            onClick={() => handleBillingCycleChange(BILLING_CYCLE.YEARLY)}
          >
            <PlanBillingLabel>Annual</PlanBillingLabel>
            {billingCycle !== BILLING_CYCLE.YEARLY && metrics.hasSavings && (
              <PlanBillingSave>
                Save {formatCurrency(metrics.annualSavings, currency)}
              </PlanBillingSave>
            )}
          </PlanBillingOption>
        </PlanBillingToggle>
      </PageHeader>

      <PricingCard data-plan-code={plan.code} data-billing-cycle={billingCycle}>
        <PlanBadge>Most Popular</PlanBadge>

        <PlanName>{plan.name}</PlanName>

        {isCycleAvailable ? (
          <PlanPrice>
            <PlanPriceAmount>{formattedPrice}</PlanPriceAmount>
            <PlanPricePeriod>/{periodLabel}</PlanPricePeriod>
          </PlanPrice>
        ) : (
          <CycleUnavailableNotice role="alert">
            <span>
              {getBillingCycleLabel(billingCycle)} pricing is not configured for this plan.
            </span>
            <SecondaryActionButton type="button" onClick={retry}>
              <FiRefreshCw aria-hidden="true" />
              Refresh pricing
            </SecondaryActionButton>
          </CycleUnavailableNotice>
        )}

        {billingCycle === BILLING_CYCLE.YEARLY && isCycleAvailable && metrics.hasSavings && (
          <>
            <PlanBillingSave>
              Save {formatCurrency(metrics.annualSavings, currency)} per year ({metrics.savingsPercentage}% off)
            </PlanBillingSave>
            {metrics.effectiveMonthlyCost !== null && (
              <EffectiveMonthlyText>
                Effective monthly cost: {formatCurrency(metrics.effectiveMonthlyCost, currency)}/month
              </EffectiveMonthlyText>
            )}
          </>
        )}

        {plan.features.length > 0 && (
          <PlanFeatures>
            {plan.features.map((feature) => (
              <PlanFeature key={feature}>
                <PlanFeatureIcon>
                  <FiCheck aria-hidden="true" />
                </PlanFeatureIcon>
                <PlanFeatureText>{feature}</PlanFeatureText>
              </PlanFeature>
            ))}
          </PlanFeatures>
        )}

        <SubscribeButton
          type="button"
          onClick={handleStartTrial}
          disabled={!isCycleAvailable}
          $fullWidth
        >
          <FiCreditCard aria-hidden="true" />
          {ctaLabel}
        </SubscribeButton>

        <GuaranteeText>
          <GuaranteeIcon>
            <FiShield aria-hidden="true" />
          </GuaranteeIcon>
          7-day free trial · Cancel anytime · No hidden charges
        </GuaranteeText>
      </PricingCard>

      <TrustBadges>
        <TrustBadge>
          <FiShield aria-hidden="true" />
          <span>Secure payments</span>
        </TrustBadge>
        <TrustBadge>
          <FiCheck aria-hidden="true" />
          <span>7-day free trial</span>
        </TrustBadge>
        <TrustBadge>
          <FiCreditCard aria-hidden="true" />
          <span>Cancel anytime</span>
        </TrustBadge>
      </TrustBadges>
    </PageWrapper>
  );
};

export default Pricing;
