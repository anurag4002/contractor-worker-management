# Phase 4.1 Summary — BUG-024 (`/profile` Infinite API Loop)

**Branch:** `fix/qa-hotfix-profile-api-loop`
**Base Commit:** `208e50cc45cb86ab1f32f1e3699722e0301c07ed` (`208e50c`)
**Status:** `IMPLEMENTED (LOCAL)`

## Root Cause
`Profile.jsx` calls `getProfile()` on mount, updating `user` in `AuthContext.jsx`. Because `clearLocalSession` in `AuthContext.jsx` was unmemoized, every `AuthProvider` re-render produced a new `clearLocalSession` reference, re-triggering `SubscriptionContext.fetchSubscription` (`setLoading(true)`). `ProtectedRoute.jsx` then unmounted `<Outlet />` (`DashboardLayout` + `Profile`) into `<RouteFallback />`, and remounted `Profile` once the subscription request finished—creating an infinite API and remount loop.

## Implemented Fix
- `frontend/src/context/AuthContext.jsx`: Extracted `clearAuthStorage`, memoized `clearLocalSession` and context action callbacks with `useCallback`, memoized provider `value` with `useMemo`, and added `sessionEpoch` (incremented on session persistence/clear or cross-tab token replacement) so same-user session replacements trigger clean revalidation without affecting `getProfile`/`updateProfile`.
- `frontend/src/services/subscription.service.js`: Added Axios `config` forwarding (`signal` cancellation support) to `getCurrentSubscription`.
- `frontend/src/context/SubscriptionContext.jsx`: Keyed subscription resolution to `(sessionEpoch, userId, normalized tenantId, roleCode)`, separated initial blocking `loading` from background `refreshing`, enforced zero-render tenant isolation, added `AbortController` cancellation, monotonic request IDs, stale-401 guards, and in-flight deduplication.
- `frontend/tests/e2e/phase4-1-profile-api-loop.mjs`: Added 25 deterministic Playwright regression tests (`REG-P41-001` – `REG-P41-025`).

## Verification (Google Colab)
- `/profile` 30s API requests: reduced from `1,000` (capped) to `3` (`1` `/auth/profile`, `1` `/subscriptions/current`, `1` `/notifications/unread-count`).
- `ProtectedRoute` 11-consumer compatibility (`/dashboard`, `/profile`, `/workers`, `/sites`, `/attendance`, `/payroll`, `/settings`, `/subscription`, `/checkout`, `/onboarding/success`, `/super-admin/dashboard`) + no-flash-before-auth check: **PASS**.
- `tests/e2e/profile-google-link.mjs`: **11 / 11 PASS** (unmodified).
- `tests/e2e/phase4-1-profile-api-loop.mjs`: **25 / 25 PASS**.
- Phase 1–4 E2E suites (`phase4-password-recovery.mjs`, `phase3-pricing-onboarding.mjs`, `phase2-registration-validation.mjs`, `phase1-ui-blockers.mjs`, `privacy-policy.mjs`): **ALL PASS**.
- `vite build`: **PASS** (`1233 modules transformed`).
- ESLint: `0` newly introduced errors (`2` pre-existing `react-refresh/only-export-components` errors match `208e50c`).
