import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FiCreditCard,
  FiShield,
  FiCheck,
  FiLoader,
  FiAlertCircle,
} from "react-icons/fi";

import { useAuth } from "../../context/AuthContext";
import { useSubscription } from "../../context/SubscriptionContext";
import { useRazorpay } from "../../hooks/useRazorpay";
import { useSubscriptionPlans } from "../../hooks/useSubscriptionPlans";
import subscriptionService from "../../services/subscription.service";
import { showSuccess } from "../../components/common/toast";
import Loader from "../../components/ui/Loader";
import ErrorState from "../../components/ui/ErrorState";

import {
  PLAN,
  BILLING_CYCLE,
  getBillingCycleLabel,
  getBillingCyclePeriod,
} from "../../constants/subscription";
import {
  DEFAULT_PLAN_CODE,
  formatCurrency,
  getPriceForCycle,
  hasOrderPriceMismatch,
  verifyCheckoutCatalogPricing,
} from "../../utils/subscriptionPricing";

import {
  PageWrapper,
  PageHeader,
  PageTitle,
  PageSubtitle,
  CheckoutCard,
  PlanSummary,
  PlanName,
  PlanPrice,
  PlanBilling,
  TrialBadge,
  OrderSummary,
  SummaryRow,
  SummaryLabel,
  SummaryValue,
  SummaryDivider,
  SummaryTotal,
  PaymentSection,
  PaymentTitle,
  PaymentDescription,
  PaymentButton,
  PaymentButtonSecondary,
  SecurityNote,
  ErrorMessage,
  FeaturesList,
  FeatureItem,
  FeatureIcon,
  FeatureText,
} from "./OnboardingPayment.style";

const OnboardingPayment = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { refreshSubscription } = useSubscription();
  const { isLoaded: razorpayLoaded, openCheckout } = useRazorpay();

  const billingCycleParam = searchParams.get("billingCycle")?.toUpperCase();
  const billingCycle =
    billingCycleParam === BILLING_CYCLE.YEARLY
      ? BILLING_CYCLE.YEARLY
      : BILLING_CYCLE.MONTHLY;
  const requestedPlanCode = searchParams.get("plan")?.trim().toUpperCase() || "";

  const {
    plan: publicPlan,
    loading: planLoading,
    isUnavailable: planUnavailable,
    retry: retryPlans,
  } = useSubscriptionPlans({
    preferredPlanCode: requestedPlanCode || DEFAULT_PLAN_CODE,
    strictPlanCode: Boolean(requestedPlanCode),
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const price = getPriceForCycle(publicPlan, billingCycle);
  const planName = publicPlan?.name || PLAN.name;
  const currency = publicPlan?.currency || PLAN.currency;
  const features = publicPlan?.features?.length ? publicPlan.features : PLAN.features;
  const pricingUnavailable = planUnavailable || price === null;

  useEffect(() => {
    if (!user) {
      navigate("/login", { replace: true });
    }
  }, [user, navigate]);

  const handlePayment = async () => {
    setError("");
    setLoading(true);

    try {
      const mismatchMessage = await verifyCheckoutCatalogPricing({
        retryPlans,
        planCode: requestedPlanCode || DEFAULT_PLAN_CODE,
        strictPlanCode: Boolean(requestedPlanCode),
        billingCycle,
        displayedPrice: price,
        displayedCurrency: currency,
      });

      if (mismatchMessage) {
        setError(mismatchMessage);
        return;
      }

      const order = await subscriptionService.createPaymentOrder(billingCycle);

      if (hasOrderPriceMismatch(order, price, currency)) {
        await retryPlans({ silent: true });
        const updatedLabel = formatCurrency(order.amount, order.currency || currency);
        setError(
          `Subscription pricing has been updated to ${updatedLabel}/${getBillingCyclePeriod(billingCycle)}. Please review the updated price and click again to confirm.`
        );
        return;
      }

      if (order.testMode || !razorpayLoaded) {
        await refreshSubscription();
        showSuccess("Trial activated! No payment required in test mode.");
        navigate("/onboarding/success", { replace: true });
        return;
      }

      const razorpayKey = import.meta.env.VITE_RAZORPAY_KEY_ID;

      const response = await openCheckout({
        key: razorpayKey,
        amount: Math.round(order.amount * 100),
        currency: order.currency,
        name: "Contractor Worker Management",
        description: `${planName} - ${getBillingCycleLabel(billingCycle)}`,
        order_id: order.providerOrderId,
        prefill: {
          name: user?.fullName || "",
          email: user?.email || "",
          contact: user?.mobileNumber || "",
        },
        notes: order.notes,
        theme: {
          color: "#2563eb",
        },
      });

      await subscriptionService.verifyPayment({
        providerOrderId: order.providerOrderId,
        providerPaymentId: response.razorpay_payment_id,
        providerSignature: response.razorpay_signature,
        billingCycle,
        amount: order.amount,
        currency: order.currency,
      });

      await refreshSubscription();
      showSuccess("Payment successful! Your subscription is now active.");
      navigate("/onboarding/success", { replace: true });
    } catch (err) {
      if (err.message === "Payment cancelled") {
        setError("Payment was cancelled. You can try again.");
      } else {
        setError(err?.message || "Payment failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSkipToDashboard = () => {
    navigate("/dashboard", { replace: true });
  };

  return (
    <PageWrapper>
      <PageHeader>
        <PageTitle>Complete Your Setup</PageTitle>
        <PageSubtitle>
          Start your 7-day free trial of {planName}
        </PageSubtitle>
      </PageHeader>

      {planLoading ? (
        <CheckoutCard>
          <Loader text="Loading plan pricing..." />
        </CheckoutCard>
      ) : pricingUnavailable ? (
        <CheckoutCard>
          <ErrorState
            message="Subscription pricing is temporarily unavailable. Please try again."
            onRetry={retryPlans}
          />
          <PaymentButtonSecondary onClick={handleSkipToDashboard}>
            Skip for now (trial only)
          </PaymentButtonSecondary>
        </CheckoutCard>
      ) : (
        <CheckoutCard>
          <PlanSummary>
            <PlanName>{planName}</PlanName>
            <PlanPrice>{formatCurrency(price, currency)}</PlanPrice>
            <PlanBilling>
              {getBillingCycleLabel(billingCycle)} — {formatCurrency(price, currency)}/{getBillingCyclePeriod(billingCycle)}
            </PlanBilling>
            <TrialBadge>7-day free trial</TrialBadge>
          </PlanSummary>

          <OrderSummary>
            <SummaryRow>
              <SummaryLabel>Plan</SummaryLabel>
              <SummaryValue>{planName}</SummaryValue>
            </SummaryRow>
            <SummaryRow>
              <SummaryLabel>Billing</SummaryLabel>
              <SummaryValue>{getBillingCycleLabel(billingCycle)}</SummaryValue>
            </SummaryRow>
            <SummaryRow>
              <SummaryLabel>Trial</SummaryLabel>
              <SummaryValue>7 Days</SummaryValue>
            </SummaryRow>
            <SummaryDivider />
            <SummaryTotal>
              <SummaryLabel>Due today</SummaryLabel>
              <SummaryValue>{formatCurrency(0, currency)}</SummaryValue>
            </SummaryTotal>
            <SummaryRow>
              <SummaryLabel>Billing starts</SummaryLabel>
              <SummaryValue>After trial ends</SummaryValue>
            </SummaryRow>
          </OrderSummary>

          <PaymentSection>
            <PaymentTitle>Payment Method</PaymentTitle>
            <PaymentDescription>
              Your payment method will be securely saved. You will not be charged during the 7-day trial. Billing begins after the trial unless cancelled.
            </PaymentDescription>

            {error && (
              <ErrorMessage>
                <FiAlertCircle /> {error}
              </ErrorMessage>
            )}

            <PaymentButton onClick={handlePayment} disabled={loading}>
              {loading ? (
                <>
                  <FiLoader className="spin" /> Processing...
                </>
              ) : (
                <>
                  <FiCreditCard /> Start 7-day free trial
                </>
              )}
            </PaymentButton>

            <PaymentButtonSecondary onClick={handleSkipToDashboard} disabled={loading}>
              Skip for now (trial only)
            </PaymentButtonSecondary>
          </PaymentSection>

          <SecurityNote>
            <FiShield /> Secure payment powered by Razorpay
          </SecurityNote>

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
        </CheckoutCard>
      )}
    </PageWrapper>
  );
};

export default OnboardingPayment;
