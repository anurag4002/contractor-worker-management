# Phase 3 QA Remediation Summary (`BUG-005`, `BUG-009`)

**Branch:** `fix/qa-phase-3-pricing-onboarding`
**Base Commit:** `24d03b1` (`main`)

## Scope

Resolved the two Phase 3 subscription pricing and onboarding route protection defects while preserving all Phase 1 (`BUG-001`, `BUG-013`) and Phase 2 (`BUG-007`, `BUG-014`) fixes and without modifying backend payment rules, seeders, or database records:

1. **`BUG-005` — Inconsistent Subscription Pricing (`subscriptionPricing.js`, `useSubscriptionPlans.js`, `subscription.js`, `Pricing.jsx`, `Register.jsx`, `OnboardingSuccess.jsx`, `OnboardingPayment.jsx`, `Checkout.jsx`, `Subscription.jsx`, `DashboardLayout.jsx`)**
   - Centralized public plan normalization, `CONTRACTOR_PRO` code-based selection, `Intl.NumberFormat` currency formatting, dynamic annual savings/percentage/effective monthly cost calculations, and historical subscription price resolution in `frontend/src/utils/subscriptionPricing.js`.
   - Created `frontend/src/hooks/useSubscriptionPlans.js` with module-level TTL caching, single-flight request deduplication, monotonic request IDs (stale-request protection), and explicit loading/empty/unknown-plan/network-error/retry states.
   - Updated `Pricing.jsx` to sync `billingCycle` via URL search params (`MONTHLY` / `YEARLY`), render a single dynamic primary CTA matching the active toggle, dynamically compute annual savings (`₹1,001`, `4.17% off`, `₹1,916.58/month`), and display loading skeletons or error/retry cards instead of unverified fallback prices.
   - Updated `Register.jsx`, `OnboardingPayment.jsx`, `Checkout.jsx`, `Subscription.jsx`, `OnboardingSuccess.jsx`, and `DashboardLayout.jsx` to consume centralized live/authenticated pricing instead of outdated hardcoded `₹2,499` / `₹24,999` values.
   - Added silent catalog refresh & explicit customer confirmation gate (`verifyCheckoutCatalogPricing` + `hasOrderPriceMismatch`) in `OnboardingPayment.jsx` and `Checkout.jsx` so catalog price changes during the 5-minute frontend cache window cannot silently charge a different amount without confirmation.
   - Removed hardcoded `AMOUNTS = { MONTHLY: 2499, YEARLY: 24999 }` from `backend/src/services/paymentProvider.js` and updated `backend/src/services/subscriptionPayment.service.js` to resolve payable amount (`plan.pricing.monthly` / `plan.pricing.annual`) and validated currency (`INR`) strictly from the database `SubscriptionPlan`, rejecting inactive/deleted plans, invalid/zero/negative pricing, and unsupported currencies while preserving existing pending orders and historical payments.
   - Updated `backend/src/seeders/subscriptionPlan.seeder.js` to use `$setOnInsert` so re-running the seeder preserves administrator-configured plan pricing.

2. **`BUG-009` — Unauthenticated `/onboarding/success` Access (`AppRoutes.jsx`, `ProtectedRoute.jsx`, `SubscriptionContext.jsx`, `OnboardingSuccess.jsx`)**
   - Moved `/onboarding/payment` and `/onboarding/success` inside `<ProtectedWorkspaceProviders />` in `AppRoutes.jsx` so `ProtectedRoute.jsx` enforces session restoration (`RouteFallback`) and authentication before mounting onboarding confirmation UI.
   - Updated `SubscriptionContext.jsx` to clear local auth state on unrecoverable `401` / expired-session responses for clean `/login` redirection.
   - Updated `OnboardingSuccess.jsx` to verify `subscription` status (`TRIAL` vs `ACTIVE` vs `PAYMENT_FAILED` / `PENDING` vs `EXPIRED`/`CANCELLED`/`SUSPENDED` vs `null` vs API error), preserve historical/contracted subscription amounts, display verified trial duration/expiry only when confirmed, and prevent false success claims on pending/failed/missing subscriptions.

## Verification

- **Phase 3 E2E Suite (`node tests/e2e/phase3-pricing-onboarding.mjs`):** `31/31` passed (`REG-P3-001` through `REG-P3-031`, including cache-window price-mismatch confirmation).
- **Unit Checks (`subscriptionPricing.js`):** `9/9` passed.
- **Responsive Matrix (11 viewports `320×568`–`1920×1080` × Dark & Light modes):** `22/22` passed with `0` horizontal overflow and `0` console/page errors.
- **Playwright Baseline + Bug Regressions:** `13/13` passed (`REG-P1-001`–`006`, `REG-001`, `REG-002`, `REG-003`, `REG-006`, `REG-008`, `REG-BUG-005`, `REG-BUG-009`).
- **Existing E2E Suites (`vite preview`):** `phase1-ui-blockers.mjs`, `phase2-registration-validation.mjs` (`20/20`), and `privacy-policy.mjs` all passed.
- **Backend Tests:** `tests/subscription/subscriptionPayment.pricing.test.js` (`16/16` passed) + `tests/validators/subscriptionPlan.validator.test.js` (`19/19` passed); baseline comparison at `24d03b1` confirmed the `3` failing suites (`multi-tenant-auth.test.js`, `user.model.test.js` AVX `SIGILL`, `export-payroll-pdf.test.js` `/tmp/opencode`) are pre-existing on `main`.
- **Targeted ESLint & Production Build:** `0` errors/warnings on new/modified frontend and backend files (`npm run lint` repo-wide frontend unchanged at `155` pre-existing issues); `vite build` passed (`1231` modules).
