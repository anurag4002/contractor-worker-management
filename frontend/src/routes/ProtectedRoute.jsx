import {
  Navigate,
  Outlet,
  useLocation,
} from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { useSubscription } from "../context/SubscriptionContext";
import RouteFallback from "../components/common/RouteFallback";

const ProtectedRoute = () => {
  const {
    loading,
    isAuthenticated,
  } = useAuth();

  const {
    loading: subscriptionLoading,
    isExpired,
    isSuperAdmin,
  } = useSubscription();

  const location = useLocation();

  if (loading || subscriptionLoading) {
    return <RouteFallback fullHeight label="Loading..." />;
  }

  const isPublicRoute =
    location.pathname === "/pricing";

  if (!isAuthenticated && !isPublicRoute) {
    return (
      <Navigate
        to="/login"
        state={{
          from: location,
        }}
        replace
      />
    );
  }

  if (!isAuthenticated) {
    return <Outlet />;
  }

  const isSubscriptionRoute =
    location.pathname === "/subscription" ||
    location.pathname === "/pricing";

  const isOnboardingRoute =
    location.pathname === "/onboarding/payment" ||
    location.pathname === "/onboarding/success";

  const isCheckoutRoute = location.pathname === "/checkout";

  if (isSuperAdmin && isOnboardingRoute) {
    return (
      <Navigate
        to="/super-admin/dashboard"
        replace
      />
    );
  }

  if (!isSuperAdmin && isExpired() && !isSubscriptionRoute && !isOnboardingRoute && !isCheckoutRoute) {
    return (
      <Navigate
        to="/subscription"
        replace
      />
    );
  }

  return <Outlet />;
};

export default ProtectedRoute;
