import { Suspense, useEffect, useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { FiClock, FiXCircle, FiCreditCard } from "react-icons/fi";

import Sidebar from "../sidebar/Sidebar";
import Header from "../header/Header";
import ErrorBoundary from "../../components/common/ErrorBoundary";
import RouteFallback from "../../components/common/RouteFallback";

import {
  LayoutWrapper,
  ContentWrapper,
  MainContent,
  TrialBanner,
  TrialBannerContent,
  TrialBannerText,
  TrialBannerTitle,
  TrialBannerDescription,
  TrialBannerActions,
  TrialBannerButton,
  TrialBannerButtonSecondary,
} from "./DashboardLayout.style";

import { useSubscription } from "../../context/SubscriptionContext";
import { useAuth } from "../../context/AuthContext";
import { useSubscriptionPlans } from "../../hooks/useSubscriptionPlans";
import { formatCurrency } from "../../utils/subscriptionPricing";

const MOBILE_QUERY = "(max-width: 768px)";

const DashboardLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(MOBILE_QUERY).matches : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia(MOBILE_QUERY);
    const handler = (e) => {
      setIsMobile(e.matches);
      if (e.matches) {
        setSidebarOpen(false);
      } else {
        setSidebarOpen(true);
      }
    };
    if (mq.addEventListener) mq.addEventListener("change", handler);
    else mq.addListener(handler);
    if (mq.matches) {
      setSidebarOpen(false);
    } else {
      setSidebarOpen(true);
    }
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", handler);
      else mq.removeListener(handler);
    };
  }, []);

  const toggleSidebar = () => {
    setSidebarOpen((prev) => !prev);
  };

  const navigate = useNavigate();
  const { user } = useAuth();
  const { subscription, isExpired, getDaysRemaining } = useSubscription();

  const isSuperAdmin =
    user?.role === "SUPER_ADMIN" || user?.role?.code === "SUPER_ADMIN";

  const showBanner = subscription && !isSuperAdmin;
  const expired = showBanner ? isExpired() : false;
  const { plan: publicPlan } = useSubscriptionPlans({
    enabled: Boolean(showBanner && expired),
  });

  if (!showBanner) {
    return (
      <LayoutWrapper>
        <Sidebar sidebarOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <ContentWrapper>
          <Header toggleSidebar={toggleSidebar} />
          <MainContent>
            <ErrorBoundary>
              <Suspense fallback={<RouteFallback />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </MainContent>
        </ContentWrapper>
      </LayoutWrapper>
    );
  }

  const daysRemaining = getDaysRemaining();
  const monthlyPriceLabel =
    publicPlan?.monthlyPrice !== null && publicPlan?.monthlyPrice !== undefined
      ? `Subscribe Monthly — ${formatCurrency(publicPlan.monthlyPrice, publicPlan.currency)}/mo`
      : "Subscribe Monthly";
  const yearlyPriceLabel =
    publicPlan?.yearlyPrice !== null && publicPlan?.yearlyPrice !== undefined
      ? `Subscribe Annual — ${formatCurrency(publicPlan.yearlyPrice, publicPlan.currency)}/yr`
      : "Subscribe Annual";

  return (
    <LayoutWrapper>
      <Sidebar sidebarOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <ContentWrapper>
        <Header toggleSidebar={toggleSidebar} />

        {subscription?.status === "TRIAL" && !expired && (
          <TrialBanner $expired={false}>
            <TrialBannerContent>
              <TrialBannerText>
                <TrialBannerTitle $expired={false}>
                  <FiClock /> 7-day free trial
                </TrialBannerTitle>
                <TrialBannerDescription>
                  {daysRemaining > 0
                    ? `${daysRemaining} day${daysRemaining !== 1 ? "s" : ""} remaining`
                    : "Trial ending soon"}
                </TrialBannerDescription>
              </TrialBannerText>
              <TrialBannerButton onClick={() => navigate("/subscription")}>
                View Subscription
              </TrialBannerButton>
            </TrialBannerContent>
          </TrialBanner>
        )}

        {expired && (
          <TrialBanner $expired={true}>
            <TrialBannerContent>
              <TrialBannerText>
                <TrialBannerTitle $expired={true}>
                  <FiXCircle /> Your free trial has ended.
                </TrialBannerTitle>
                <TrialBannerDescription>
                  Subscribe now to continue using all features.
                </TrialBannerDescription>
              </TrialBannerText>
              <TrialBannerActions>
                <TrialBannerButton onClick={() => navigate("/checkout", { state: { billingCycle: "MONTHLY" } })}>
                  <FiCreditCard />
                  {monthlyPriceLabel}
                </TrialBannerButton>
                <TrialBannerButtonSecondary onClick={() => navigate("/checkout", { state: { billingCycle: "YEARLY" } })}>
                  <FiCreditCard />
                  {yearlyPriceLabel}
                </TrialBannerButtonSecondary>
              </TrialBannerActions>
            </TrialBannerContent>
          </TrialBanner>
        )}

        <MainContent>
          <ErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </MainContent>
      </ContentWrapper>
    </LayoutWrapper>
  );
};

export default DashboardLayout;
