import { Suspense } from "react";
import {
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import SuperAdminRoute from "./SuperAdminRoute";
import ErrorBoundary from "../components/common/ErrorBoundary";
import RouteFallback from "../components/common/RouteFallback";
import RouteSeoManager from "../components/common/RouteSeoManager";
import LandingPage from "../pages/landing/LandingPage";
import { lazyWithRetry } from "../utils/lazyWithRetry";

const ProtectedWorkspaceProviders = lazyWithRetry(
  () => import("./ProtectedWorkspaceProviders"),
  "protected-workspace-providers"
);
const GoogleOAuthBoundary = lazyWithRetry(
  () => import("../components/auth/GoogleOAuthBoundary"),
  "google-oauth-boundary"
);

const DashboardLayout = lazyWithRetry(
  () => import("../layouts/dashboardlayout/DashboardLayout"),
  "dashboard-layout"
);
const SuperAdminLayout = lazyWithRetry(
  () => import("../layouts/superadminlayout/SuperAdminLayout"),
  "superadmin-layout"
);

const Login = lazyWithRetry(() => import("../pages/auth/Login"), "login");
const Register = lazyWithRetry(() => import("../pages/auth/Register"), "register");
const ForgotPassword = lazyWithRetry(
  () => import("../pages/auth/ForgotPassword"),
  "forgot-password"
);
const ResetPassword = lazyWithRetry(
  () => import("../pages/auth/ResetPassword"),
  "reset-password"
);

const Dashboard = lazyWithRetry(() => import("../pages/dashboard/Dashboard"), "dashboard");
const Workers = lazyWithRetry(() => import("../pages/workers/Workers"), "workers");
const WorkerDetails = lazyWithRetry(
  () => import("../pages/workers/WorkerDetails"),
  "worker-details"
);
const EditWorker = lazyWithRetry(
  () => import("../pages/workers/EditWorker"),
  "edit-worker"
);
const Attendance = lazyWithRetry(() => import("../pages/attendance/Attendance"), "attendance");
const Salary = lazyWithRetry(() => import("../pages/salary/Salary"), "salary");
const Sites = lazyWithRetry(() => import("../pages/sites/Sites"), "sites");
const Payroll = lazyWithRetry(() => import("../pages/payroll/Payroll"), "payroll");
const Reports = lazyWithRetry(() => import("../pages/reports/Reports"), "reports");
const Settings = lazyWithRetry(() => import("../pages/settings/Settings"), "settings");

const Profile = lazyWithRetry(() => import("../pages/auth/profile/Profile"), "profile");
const ChangePassword = lazyWithRetry(
  () => import("../pages/auth/ChangePassword"),
  "change-password"
);
const PrivacyPolicy = lazyWithRetry(
  () => import("../pages/legal/PrivacyPolicy"),
  "privacy-policy"
);

const Pricing = lazyWithRetry(() => import("../pages/subscription/Pricing"), "pricing");
const Subscription = lazyWithRetry(
  () => import("../pages/subscription/Subscription"),
  "subscription"
);
const OnboardingPayment = lazyWithRetry(
  () => import("../pages/subscription/OnboardingPayment"),
  "onboarding-payment"
);
const OnboardingSuccess = lazyWithRetry(
  () => import("../pages/subscription/OnboardingSuccess"),
  "onboarding-success"
);
const Checkout = lazyWithRetry(() => import("../pages/subscription/Checkout"), "checkout");

const SuperAdminLogin = lazyWithRetry(
  () => import("../pages/superadmin/SuperAdminLogin"),
  "superadmin-login"
);
const SuperAdminDashboard = lazyWithRetry(
  () => import("../pages/superadmin/SuperAdminDashboard"),
  "superadmin-dashboard"
);
const Contractors = lazyWithRetry(
  () => import("../pages/superadmin/Contractors"),
  "superadmin-contractors"
);
const ContractorDetails = lazyWithRetry(
  () => import("../pages/superadmin/ContractorDetails"),
  "superadmin-contractor-details"
);
const Subscriptions = lazyWithRetry(
  () => import("../pages/superadmin/Subscriptions"),
  "superadmin-subscriptions"
);
const Plans = lazyWithRetry(() => import("../pages/superadmin/Plans"), "superadmin-plans");
const Payments = lazyWithRetry(
  () => import("../pages/superadmin/Payments"),
  "superadmin-payments"
);
const Expiring = lazyWithRetry(
  () => import("../pages/superadmin/Expiring"),
  "superadmin-expiring"
);

const AppRoutes = () => {
  return (
    <ErrorBoundary>
      <RouteSeoManager />
      <Suspense fallback={<RouteFallback fullHeight />}>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<LandingPage />} />

          <Route
            path="/login"
            element={
              <GoogleOAuthBoundary>
                <Login />
              </GoogleOAuthBoundary>
            }
          />

          <Route
            path="/register"
            element={
              <GoogleOAuthBoundary>
                <Register />
              </GoogleOAuthBoundary>
            }
          />

          <Route path="/pricing" element={<Pricing />} />

          <Route path="/forgot-password" element={<ForgotPassword />} />

          <Route path="/reset-password" element={<ResetPassword />} />

          <Route path="/super-admin/login" element={<SuperAdminLogin />} />

          <Route path="/privacy-policy" element={<PrivacyPolicy />} />

          {/* Protected Routes */}
          <Route element={<ProtectedWorkspaceProviders />}>
            <Route path="/onboarding/payment" element={<OnboardingPayment />} />

            <Route path="/onboarding/success" element={<OnboardingSuccess />} />

            <Route element={<DashboardLayout />}>
              <Route
                path="/dashboard"
                element={
                  <ErrorBoundary>
                    <Dashboard />
                  </ErrorBoundary>
                }
              />

              <Route path="/workers" element={<Workers />} />

              <Route path="/workers/:id" element={<WorkerDetails />} />

              <Route path="/workers/:id/edit" element={<EditWorker />} />

              <Route path="/attendance" element={<Attendance />} />

              <Route path="/salary" element={<Salary />} />

              <Route path="/sites" element={<Sites />} />

              <Route path="/payroll" element={<Payroll />} />

              <Route path="/reports" element={<Reports />} />

              <Route path="/settings" element={<Settings />} />

              <Route
                path="/profile"
                element={
                  <GoogleOAuthBoundary>
                    <Profile />
                  </GoogleOAuthBoundary>
                }
              />

              <Route path="/change-password" element={<ChangePassword />} />

              <Route path="/subscription" element={<Subscription />} />

              <Route path="/checkout" element={<Checkout />} />
            </Route>
          </Route>

          {/* Super Admin Routes */}
          <Route
            path="/super-admin"
            element={<Navigate to="/super-admin/dashboard" replace />}
          />

          <Route element={<SuperAdminRoute />}>
            <Route element={<SuperAdminLayout />}>
              <Route
                path="/super-admin/dashboard"
                element={
                  <ErrorBoundary description="Failed to load the platform dashboard.">
                    <SuperAdminDashboard />
                  </ErrorBoundary>
                }
              />
              <Route
                path="/super-admin/contractors"
                element={
                  <ErrorBoundary description="Failed to load contractors.">
                    <Contractors />
                  </ErrorBoundary>
                }
              />
              <Route
                path="/super-admin/contractors/:tenantId"
                element={
                  <ErrorBoundary description="Failed to load contractor details.">
                    <ContractorDetails />
                  </ErrorBoundary>
                }
              />
              <Route
                path="/super-admin/subscriptions"
                element={
                  <ErrorBoundary description="Failed to load subscriptions.">
                    <Subscriptions />
                  </ErrorBoundary>
                }
              />
              <Route
                path="/super-admin/payments"
                element={
                  <ErrorBoundary description="Failed to load payments.">
                    <Payments />
                  </ErrorBoundary>
                }
              />
              <Route
                path="/super-admin/expiring"
                element={
                  <ErrorBoundary description="Failed to load expiring subscriptions.">
                    <Expiring />
                  </ErrorBoundary>
                }
              />
              <Route
                path="/super-admin/plans"
                element={
                  <ErrorBoundary description="Failed to load subscription plans.">
                    <Plans />
                  </ErrorBoundary>
                }
              />
            </Route>
          </Route>

          {/* 404 */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
};

export default AppRoutes;
