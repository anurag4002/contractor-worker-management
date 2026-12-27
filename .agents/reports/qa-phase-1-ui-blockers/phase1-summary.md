# Phase 1 QA Remediation Summary (`BUG-001`, `BUG-013`)

**Branch:** `fix/qa-phase-1-ui-blockers`
**Base Commit:** `7a8676e` (`main`)

## Scope

Resolved the two Phase 1 major UI blockers without altering unrelated modules, registration validation rules (`BUG-007`), or `errorMapper` allowlist behavior (`BUG-014`):

1. **`BUG-001` — Landing Page Sections Remain Invisible (`opacity: 0`)**
   - Moved `ScrollReveal` from whole-section wrappers (`#features`, `#modules`, `#workflow`, `#why-choose-us`, `#contact`) onto `SectionHeader` and individual cards (`fullHeight` preserved on grid cards).
   - Updated `useInViewObserver` (`threshold: 0.01` default) with `try/catch` + `IntersectionObserver`-unavailable fallbacks, above-viewport reveal (`boundingClientRect.top < viewportBottom`) for `once: true` observers, and a single shared `rAF`-throttled passive scroll/resize check that automatically detaches once pending elements reveal or unmount.
   - Removed `content-visibility: auto` and underestimated `contain-intrinsic-size` hints from landing sections in `LandingPage.style.js` to eliminate `+2255px` layout shifts and offscreen paint skipping.
   - Added `location.hash` scroll handling on mount and `prefers-reduced-motion` support for anchor scrolling in `LandingPage.jsx`.

2. **`BUG-013` — Registration Validation Layout Collision**
   - Moved `<FormError>` outside `</InputWrapper>` in `Register.jsx` for `companyName`, `fullName`, `email`, `mobileNumber`, `username`, and `password` (matching `confirmPassword` and `pincode`).
   - Added `id="register-<field>-error"` plus `aria-invalid` and `aria-describedby` associations on all 8 validated fields.
   - Enforced `grid-template-columns: minmax(0, 1fr); min-width: 0;` on `InputGroup`, `width: 100%; min-width: 0;` on `InputWrapper`, and flex-safe multi-line error wrapping with non-shrinking icon alignment in `FormError.jsx`.

## Verification

- **Targeted ESLint** on all modified source files and `frontend/tests/e2e/phase1-ui-blockers.mjs`: `0` errors, `0` warnings.
- **Repository-wide ESLint:** Same `155` pre-existing issues (`124` errors, `31` warnings) confirmed on base commit `7a8676e` (`main`) and current branch.
- **Production Build (`npm run build`):** Passed (`1228` modules transformed).
- **Regression Test (`node tests/e2e/phase1-ui-blockers.mjs`):** Passed across `390×844`, `320×568`, and `1440×900` plus reduced motion against `vite preview`.
