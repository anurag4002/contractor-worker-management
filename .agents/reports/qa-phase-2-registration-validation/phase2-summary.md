# Phase 2 QA Remediation Summary (`BUG-007`, `BUG-014`)

**Branch:** `fix/qa-phase-2-registration-validation`
**Base Commit:** `a5bdd95` (`main`)

## Scope

Resolved the two Phase 2 registration validation defects on `/register` while preserving all Phase 1 fixes (`BUG-001`, `BUG-013`) and existing backend/business rules:

1. **`BUG-007` — Native Browser Validation Popups (`Register.jsx`, `auth.validator.js`)**
   - Added `noValidate` to `<RegisterForm>` while preserving semantic `required`, `type="email"`, `type="password"`, and `autoComplete` attributes.
   - Consolidated registration field validation into `validateRegisterField` and `validateRegister` inside `frontend/src/validators/auth.validator.js`, reusing `validateEmail`, `validatePassword`, and `validateConfirmPassword`, covering empty `confirmPassword`, whitespace-only/min/max bounds, and existing backend password complexity/length rules (`8–20` chars with uppercase, lowercase, digit, and `@$!%*?&`) without trimming passwords.
   - Added post-render focus and viewport centering (`focus({ preventScroll: true })` + `scrollIntoView` respecting `usePrefersReducedMotion()`) on the first invalid field.
   - Updated `handleChange` to re-validate the edited field (after submission or when an error is present) without clearing unrelated field errors.

2. **`BUG-014` — Generic Validation Error Messages (`FormError.jsx`, `errorMapper.js`, `Register.jsx`)**
   - Added a backward-compatible `trusted = false` prop to `FormError.jsx` so trusted local client-side validation strings (still checked against `!hasTechnicalDetails(error)`) render directly as React text, while untrusted server errors continue through `getFriendlyMessage()`.
   - Separated `serverFieldErrors` in `Register.jsx` and sanitized backend `errors` objects via `sanitizeFieldErrors()` from `errorMapper.js`.
   - Strengthened `technicalPatterns` in `errorMapper.js` (runtime error names, `node_modules`, and Unix/Windows paths) and added safe registration Joi validation phrases to `friendlyStringPatterns` (gated by `!hasTechnicalDetails`).

## Verification

- **Phase 2 E2E Suite (`node tests/e2e/phase2-registration-validation.mjs`):** `20/20` passed (`REG-P2-001` through `REG-P2-020`).
- **Unit Checks (`auth.validator.js` & `errorMapper.js`):** `10/10` passed.
- **Responsive Matrix (11 viewports `320×568`–`1920×1080` + light/dark themes):** `11/11` passed with `0` overflow and `0` console/page errors.
- **Existing E2E Suites:** `phase1-ui-blockers.mjs`, `privacy-policy.mjs`, `phase1-regression.spec.js` (`6/6`), and `public-regression.spec.js` (`REG-001`, `REG-003`, `REG-006`, `REG-008`: `4/4`) all passed.
- **Targeted ESLint & Production Build:** `0` errors/warnings on modified/added files (`npm run lint` repo-wide unchanged at `155` pre-existing issues); `vite build` passed (`1228` modules).
