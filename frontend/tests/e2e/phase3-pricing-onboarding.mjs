import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { chromium } from "playwright";

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const waitForServer = async (url, timeoutMs = 15000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Wait for vite preview readiness
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
};

const makeJwt = (expOffsetSec = 3600) => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      userId: "67a100000000000000000001",
      role: "TENANT_ADMIN",
      tenantId: "67a100000000000000000099",
      exp: Math.floor(Date.now() / 1000) + expOffsetSec,
    })
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
};

const MOCK_USER = {
  _id: "67a100000000000000000001",
  id: "67a100000000000000000001",
  fullName: "Rahul Sharma",
  email: "rahul.qa@example.com",
  mobileNumber: "9876543210",
  role: "TENANT_ADMIN",
  tenantId: "67a100000000000000000099",
};

const DEFAULT_PUBLIC_PLAN = {
  id: "6a8fe85cd80b73e7b6bd8011",
  name: "Contractor Pro",
  code: "CONTRACTOR_PRO",
  description: "Complete workforce management solution for contractors with unlimited access.",
  monthlyPrice: 2000,
  yearlyPrice: 22999,
  currency: "INR",
  features: [
    "Unlimited Workers",
    "Unlimited Sites",
    "Unlimited Admins",
    "Attendance",
    "Payroll",
    "Reports",
    "Advanced Reports",
    "Priority Support",
  ],
  limits: { maxWorkers: null, maxSites: null, maxAdmins: null },
};

const MULTIPLE_PLANS = [
  {
    id: "6a8fe85cd80b73e7b6bd8001",
    name: "Starter Plan",
    code: "STARTER",
    monthlyPrice: 999,
    yearlyPrice: 9999,
    currency: "INR",
    features: ["Up to 25 Workers", "2 Sites"],
  },
  DEFAULT_PUBLIC_PLAN,
  {
    id: "6a8fe85cd80b73e7b6bd8099",
    name: "Enterprise Plan",
    code: "ENTERPRISE",
    monthlyPrice: 4999,
    yearlyPrice: 49999,
    currency: "INR",
    features: ["Dedicated Support", "Custom SLA"],
  },
];

const ACTIVE_TRIAL_SUB = {
  status: "TRIAL",
  plan: "CONTRACTOR_PRO",
  billingCycle: "MONTHLY",
  trialStart: "2026-12-27T00:00:00.000Z",
  trialEnd: "2030-01-03T00:00:00.000Z",
  daysRemaining: 7,
  startDate: null,
  endDate: null,
};

const ACTIVE_PAID_SUB = {
  status: "ACTIVE",
  plan: "CONTRACTOR_PRO",
  billingCycle: "YEARLY",
  trialStart: null,
  trialEnd: null,
  daysRemaining: 365,
  startDate: "2026-12-27T00:00:00.000Z",
  endDate: "2027-12-27T00:00:00.000Z",
};

const seedAuthSession = async (page, { token = makeJwt(3600), user = MOCK_USER, refreshToken = "mock-refresh" } = {}) => {
  await page.addInitScript(
    ({ t, u, r }) => {
      if (t) {
        localStorage.setItem("token", t);
        localStorage.setItem("accessToken", t);
      } else {
        localStorage.removeItem("token");
        localStorage.removeItem("accessToken");
      }
      if (u) {
        localStorage.setItem("user", JSON.stringify(u));
      } else {
        localStorage.removeItem("user");
      }
      if (r) {
        localStorage.setItem("refreshToken", r);
      } else {
        localStorage.removeItem("refreshToken");
      }
    },
    { t: token, u: user, r: refreshToken }
  );
};

const clearAuthStorage = async (page) => {
  await page.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
};

const createContextWithRoutes = async (browser, viewport, handler) => {
  const context = await browser.newContext({
    viewport,
    isMobile: viewport.width <= 480,
    hasTouch: viewport.width <= 768,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.route("https://accounts.google.com/gsi/client*", (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
  );

  await page.route("**/api/v1/**", async (route) => {
    if (handler) {
      const handled = await handler(route);
      if (handled) return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: {} }),
    });
  });

  return { context, page, pageErrors };
};

const run = async () => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const previewProc = spawn(
    "npx",
    ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { cwd: process.cwd(), stdio: "ignore", detached: false }
  );

  let browser;
  const passed = [];

  try {
    await waitForServer(baseUrl);
    browser = await chromium.launch({ headless: true });

    // ------------------------------------------------------------------
    // Group A: Public Pricing, Calculations, Caching, Error/Loading States
    // ------------------------------------------------------------------
    {
      let publicPlansPayload = [DEFAULT_PUBLIC_PLAN];
      let publicPlansDelayMs = 0;
      let publicPlansMode = "ok"; // ok | network_error | server_500 | empty | malformed
      let publicPlansCalls = 0;

      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async (route) => {
          const url = route.request().url();
          if (!url.includes("/subscription-plans/public")) return false;
          publicPlansCalls += 1;

          if (publicPlansDelayMs > 0) {
            await new Promise((r) => setTimeout(r, publicPlansDelayMs));
          }

          if (publicPlansMode === "network_error") {
            await route.abort("failed");
            return true;
          }

          if (publicPlansMode === "server_500") {
            await route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ success: false, message: "Internal error" }),
            });
            return true;
          }

          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              success: true,
              statusCode: 200,
              data: publicPlansPayload,
            }),
          });
          return true;
        }
      );

      // REG-P3-014: Loading state during delayed API response (never flashes 2499)
      publicPlansDelayMs = 450;
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "domcontentloaded" });
      await page.locator('[aria-label="Loading pricing"]').waitFor({ state: "visible" });
      const loadingBody = await page.locator("body").innerText();
      assert.equal(loadingBody.includes("2,499"), false, "REG-P3-014: Hardcoded 2,499 flashed during load");
      await page.getByText("Contractor Pro").waitFor({ state: "visible" });
      passed.push("REG-P3-014");
      publicPlansDelayMs = 0;

      // REG-P3-001, REG-P3-002, REG-P3-004: Public API handled & Monthly pricing + CTA match backend
      const monthlyBtn = page.getByRole("button", { name: /^Monthly$/i });
      const annualBtn = page.getByRole("button", { name: /Annual/i });
      assert.equal(await monthlyBtn.getAttribute("aria-pressed"), "true");
      assert.equal(await annualBtn.getAttribute("aria-pressed"), "false");

      const pricingMonthlyText = await page.locator("main").innerText();
      assert.ok(pricingMonthlyText.includes("₹2,000"), "REG-P3-002: Missing ₹2,000 monthly price");
      assert.ok(pricingMonthlyText.includes("/month"), "REG-P3-002: Missing /month label");

      const primaryCta = page.getByRole("button", { name: /Start 7-day free trial/i });
      assert.equal(await primaryCta.count(), 1, "Duplicate primary trial CTA should be removed");
      assert.ok(
        (await primaryCta.innerText()).includes("₹2,000/mo"),
        "REG-P3-004: Monthly CTA must show ₹2,000/mo"
      );
      passed.push("REG-P3-001", "REG-P3-002", "REG-P3-004");

      // REG-P3-003, REG-P3-005, REG-P3-012: Annual toggle, CTA, dynamic savings & percentage
      await annualBtn.click();
      await page.getByText("₹22,999", { exact: true }).waitFor({ state: "visible" });
      assert.equal(await annualBtn.getAttribute("aria-pressed"), "true");
      assert.equal(await monthlyBtn.getAttribute("aria-pressed"), "false");
      const pricingAnnualText = await page.locator("main").innerText();
      assert.ok(pricingAnnualText.includes("₹22,999"), "REG-P3-003: Missing ₹22,999 yearly price");
      assert.ok(pricingAnnualText.includes("/year"), "REG-P3-003: Missing /year label");
      assert.ok(
        (await primaryCta.innerText()).includes("₹22,999/yr"),
        "REG-P3-005: Annual CTA must show ₹22,999/yr"
      );
      assert.ok(pricingAnnualText.includes("Save ₹1,001 per year"), "REG-P3-012: Missing ₹1,001 savings");
      assert.ok(pricingAnnualText.includes("4.17% off"), "REG-P3-012: Missing 4.17% calculation");
      assert.ok(pricingAnnualText.includes("₹1,916.58/month"), "REG-P3-012: Missing ₹1,916.58 effective monthly");
      passed.push("REG-P3-003", "REG-P3-005", "REG-P3-012");

      // REG-P3-006: Switching Annual back to Monthly updates all related UI
      await monthlyBtn.click();
      await page.getByText("₹2,000", { exact: true }).waitFor({ state: "visible" });
      assert.equal(await monthlyBtn.getAttribute("aria-pressed"), "true");
      assert.ok((await page.locator("main").innerText()).includes("₹2,000"));
      assert.ok((await primaryCta.innerText()).includes("₹2,000/mo"));
      passed.push("REG-P3-006");

      // REG-P3-007: Rapid billing-cycle toggles preserve final selection
      await annualBtn.click();
      await monthlyBtn.click();
      await annualBtn.click();
      await monthlyBtn.click();
      await annualBtn.click();
      await page.getByText("₹22,999", { exact: true }).waitFor({ state: "visible" });
      assert.equal(await annualBtn.getAttribute("aria-pressed"), "true");
      assert.ok((await primaryCta.innerText()).includes("₹22,999/yr"));
      passed.push("REG-P3-007");

      // REG-P3-010: Selected plan & billing cycle reach /register, and Back preserves Annual on /pricing
      const callsBeforeNav = publicPlansCalls;
      await primaryCta.click();
      await page.waitForURL("**/register?billingCycle=YEARLY");
      // REG-P3-008: Registration pricing matches selected public offer (and reuses module cache without duplicate API call!)
      await page.getByTestId("register-plan-badge").getByText("₹22,999/year").waitFor({ state: "visible" });
      assert.equal(publicPlansCalls, callsBeforeNav, "SPA navigation should reuse cached plans without duplicate fetch");
      passed.push("REG-P3-008", "REG-P3-010");

      // Browser Back from /register returns to /pricing with Annual still selected
      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.waitForURL("**/pricing?billingCycle=YEARLY");
      await page.getByText("₹22,999", { exact: true }).waitFor({ state: "visible" });
      assert.equal(await page.getByRole("button", { name: /Annual/i }).getAttribute("aria-pressed"), "true");

      // REG-P3-009: Direct navigation to /register defaults to Monthly and shows ₹2,000/month
      await page.goto(`${baseUrl}/register`, { waitUntil: "networkidle" });
      await page.getByTestId("register-plan-badge").getByText("₹2,000/month").waitFor({ state: "visible" });
      passed.push("REG-P3-009");

      // REG-P3-011: Mock different subscription prices and verify /pricing & /register update dynamically
      publicPlansPayload = [
        {
          ...DEFAULT_PUBLIC_PLAN,
          name: "Contractor Pro Max",
          monthlyPrice: 3500,
          yearlyPrice: 36000,
        },
      ];
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
      await page.getByText("₹3,500", { exact: true }).waitFor({ state: "visible" });
      assert.ok(
        (await page.getByRole("button", { name: /Start 7-day free trial/i }).innerText()).includes("₹3,500/mo")
      );
      await page.getByRole("button", { name: /Annual/i }).click();
      await page.getByText("₹36,000", { exact: true }).waitFor({ state: "visible" });
      assert.ok((await page.locator("main").innerText()).includes("Save ₹6,000 per year"));
      await page.getByRole("button", { name: /Start 7-day free trial/i }).click();
      await page.waitForURL("**/register?billingCycle=YEARLY");
      await page.getByTestId("register-plan-badge").getByText("₹36,000/year").waitFor({ state: "visible" });
      passed.push("REG-P3-011");

      // REG-P3-013: Multiple subscription plans select CONTRACTOR_PRO by code (not index 0) and support plan switching
      publicPlansPayload = MULTIPLE_PLANS;
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
      const multiText = await page.locator("main").innerText();
      assert.ok(multiText.includes("₹2,000"), "REG-P3-013: Should select CONTRACTOR_PRO (₹2,000), not index 0 Starter (₹999)");
      await page.getByRole("button", { name: "Enterprise Plan" }).click();
      await page.getByText("₹4,999", { exact: true }).waitFor({ state: "visible" });
      // Unknown plan code handling
      await page.goto(`${baseUrl}/pricing?plan=UNKNOWN_PLAN_XYZ`, { waitUntil: "networkidle" });
      assert.ok((await page.locator("main").innerText()).includes("Requested plan not found"));
      await page.getByRole("button", { name: /View Standard Plan/i }).click();
      await page.getByText("₹2,000", { exact: true }).waitFor({ state: "visible" });
      passed.push("REG-P3-013");

      // REG-P3-015: Empty subscription API response
      publicPlansPayload = [];
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
      const emptyText = await page.locator("main").innerText();
      assert.ok(emptyText.includes("No subscription plans available"));
      assert.equal(emptyText.includes("₹2,499"), false);
      assert.ok(await page.getByRole("button", { name: /Retry/i }).isVisible());
      passed.push("REG-P3-015");

      // REG-P3-016: Network failure & retry behavior on /pricing and /register (preserving form data)
      publicPlansMode = "network_error";
      publicPlansPayload = [DEFAULT_PUBLIC_PLAN];
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
      assert.ok((await page.locator("main").innerText()).includes("Pricing temporarily unavailable"));
      publicPlansMode = "ok";
      await page.getByRole("button", { name: /Retry/i }).click();
      await page.getByText("₹2,000", { exact: true }).waitFor({ state: "visible" });

      publicPlansMode = "network_error";
      await page.goto(`${baseUrl}/register`, { waitUntil: "networkidle" });
      await page.locator('input[name="companyName"]').fill("Preserved Form Co");
      assert.ok((await page.getByTestId("register-plan-badge").innerText()).includes("Pricing unavailable"));
      publicPlansMode = "ok";
      await page.getByTestId("register-plan-badge").getByRole("button", { name: /Retry/i }).click();
      await page.getByText("₹2,000/month").waitFor({ state: "visible" });
      assert.equal(await page.locator('input[name="companyName"]').inputValue(), "Preserved Form Co");
      passed.push("REG-P3-016");

      // REG-P3-017: Malformed / missing / edge-case price values (negative, missing yearly, zero monthly, annual >= 12x)
      publicPlansPayload = [
        {
          id: "malformed-plan",
          name: "Broken Plan",
          code: "CONTRACTOR_PRO",
          monthlyPrice: -500,
          yearlyPrice: null,
          currency: "INR",
          features: ["Feature A"],
        },
      ];
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
      const malformedText = await page.locator("main").innerText();
      assert.ok(malformedText.includes("Pricing temporarily unavailable"));
      assert.equal(malformedText.includes("₹NaN"), false);

      // Edge case: monthlyPrice = 0 and yearlyPrice = 0 (no Infinity% or NaN%)
      publicPlansPayload = [
        {
          ...DEFAULT_PUBLIC_PLAN,
          monthlyPrice: 0,
          yearlyPrice: 1200,
        },
      ];
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
      const zeroText = await page.locator("main").innerText();
      assert.ok(zeroText.includes("₹0"), "Zero monthly price should format cleanly as ₹0");
      assert.equal(zeroText.includes("NaN"), false);
      assert.equal(zeroText.includes("Infinity"), false);
      passed.push("REG-P3-017");

      // REG-P3-029 & REG-P3-030: Light & Dark mode + no horizontal overflow or CTA overlap on mobile (320px & 390px)
      publicPlansPayload = [DEFAULT_PUBLIC_PLAN];
      await page.setViewportSize({ width: 320, height: 568 });
      for (const theme of ["dark", "light"]) {
        await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
        await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
        const metrics = await page.evaluate(() => {
          const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
          const cta = document.querySelector('button[type="button"]:last-of-type');
          const toggleBtns = Array.from(document.querySelectorAll('[aria-label="Billing cycle"] button'));
          const rectsOverlap = toggleBtns.length === 2
            ? toggleBtns[0].getBoundingClientRect().right > toggleBtns[1].getBoundingClientRect().left + 1
            : false;
          return {
            docOverflow,
            rectsOverlap,
            ctaWidth: cta ? Math.round(cta.getBoundingClientRect().width) : 0,
            bg: getComputedStyle(document.body).backgroundColor,
          };
        });
        assert.equal(metrics.docOverflow, false, `REG-P3-030: Horizontal overflow at 320px (${theme})`);
        assert.equal(metrics.rectsOverlap, false, `REG-P3-030: Toggle overlap at 320px (${theme})`);
        assert.ok(metrics.ctaWidth > 100, `REG-P3-029: CTA missing at 320px (${theme})`);
      }
      passed.push("REG-P3-029", "REG-P3-030");

      assert.equal(pageErrors.length, 0, `Unexpected page errors in Group A: ${pageErrors.join("; ")}`);
      await context.close();
    }

    // ------------------------------------------------------------------
    // Group B: Onboarding Success Protection, Auth States & Historical Pricing
    // ------------------------------------------------------------------
    {
      // REG-P3-018: Unauthenticated navigation to /onboarding/success redirects to /login without flashing
      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async () => false
      );
      await clearAuthStorage(page);
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      await page.waitForURL("**/login");
      const loginText = await page.locator("body").innerText();
      assert.equal(loginText.includes("free trial has started"), false, "REG-P3-018: Must not show success text");
      passed.push("REG-P3-018");
      assert.equal(pageErrors.length, 0);
      await context.close();
    }

    {
      // REG-P3-019: Delayed auth restoration shows loading, zero success flash before profile completes
      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async (route) => {
          const url = route.request().url();
          if (url.includes("/auth/profile")) {
            await new Promise((r) => setTimeout(r, 450));
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: MOCK_USER }),
            });
            return true;
          }
          if (url.includes("/subscriptions/current")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: ACTIVE_TRIAL_SUB }),
            });
            return true;
          }
          if (url.includes("/subscription-plans/public")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: [DEFAULT_PUBLIC_PLAN] }),
            });
            return true;
          }
          return false;
        }
      );

      // Token exists without stored user -> triggers AuthContext startup restoration
      await seedAuthSession(page, { token: makeJwt(3600), user: null, refreshToken: "mock-refresh" });
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(120);
      const midRestoreText = await page.locator("body").innerText();
      assert.equal(
        midRestoreText.includes("Welcome to") || midRestoreText.includes("trial has started"),
        false,
        "REG-P3-019: Success content flashed before auth restoration completed"
      );
      await page.getByText("Welcome to Contractor Pro!").waitFor({ state: "visible" });
      passed.push("REG-P3-019");
      assert.equal(pageErrors.length, 0);
      await context.close();
    }

    {
      // REG-P3-020, REG-P3-025, REG-P3-026: Authenticated confirmed active trial + browser refresh + Back nav
      let subPayload = ACTIVE_TRIAL_SUB;
      let publicPayload = [DEFAULT_PUBLIC_PLAN];

      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async (route) => {
          const url = route.request().url();
          if (url.includes("/subscriptions/current")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: subPayload }),
            });
            return true;
          }
          if (url.includes("/subscription-plans/public")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: publicPayload }),
            });
            return true;
          }
          return false;
        }
      );

      await seedAuthSession(page);
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      const trialText = await page.locator("main").innerText();
      assert.ok(trialText.includes("Welcome to Contractor Pro!"));
      assert.ok(trialText.includes("free trial has started"));
      assert.ok(trialText.includes("Monthly"));
      assert.ok(trialText.includes("₹2,000/month"), `REG-P3-020: Expected ₹2,000/month, got ${trialText}`);
      assert.equal(trialText.includes("2,499"), false, "REG-P3-020: Must not show hardcoded 2,499");
      passed.push("REG-P3-020");

      // REG-P3-025: Browser refresh preserves verified onboarding success
      await page.reload({ waitUntil: "networkidle" });
      await page.getByText("Welcome to Contractor Pro!").waitFor({ state: "visible" });
      passed.push("REG-P3-025");

      // REG-P3-026: Click Go to dashboard -> /dashboard (replace), Back skips /onboarding/success without loop
      await page.getByRole("button", { name: /Go to dashboard/i }).click();
      await page.waitForURL("**/dashboard");
      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(250);
      assert.equal(page.url().includes("/onboarding/success"), false, "REG-P3-026: Back after dashboard should not revisit /onboarding/success");
      assert.ok(page.url().includes("/pricing"), `REG-P3-026: Expected Back to return to /pricing, got ${page.url()}`);
      passed.push("REG-P3-026");

      // REG-P3-021: Authenticated user with confirmed paid plan
      subPayload = ACTIVE_PAID_SUB;
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      const paidText = await page.locator("main").innerText();
      assert.ok(paidText.includes("Your subscription is active"));
      assert.equal(paidText.includes("free trial has started"), false, "REG-P3-021: Active paid plan must not claim trial started");
      assert.ok(paidText.includes("Yearly"));
      assert.ok(paidText.includes("₹22,999/year"));
      passed.push("REG-P3-021");

      // REG-P3-028: Historical subscription price preserved when public catalog price changes
      subPayload = {
        ...ACTIVE_PAID_SUB,
        billingCycle: "MONTHLY",
        lastPaymentAmount: 2000,
        currency: "INR",
      };
      publicPayload = [
        {
          ...DEFAULT_PUBLIC_PLAN,
          monthlyPrice: 3200,
          yearlyPrice: 34999,
        },
      ];
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      const historicalText = await page.locator("main").innerText();
      assert.ok(
        historicalText.includes("₹2,000/month"),
        `REG-P3-028: Historical ₹2,000/month overwritten by catalog price: ${historicalText}`
      );
      assert.equal(historicalText.includes("₹3,200"), false);
      passed.push("REG-P3-028");

      assert.equal(pageErrors.length, 0);
      await context.close();
    }

    {
      // REG-P3-022: Incomplete onboarding (subscription === null) redirects to /onboarding/payment
      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async (route) => {
          const url = route.request().url();
          if (url.includes("/subscriptions/current")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: null }),
            });
            return true;
          }
          if (url.includes("/subscription-plans/public")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: [DEFAULT_PUBLIC_PLAN] }),
            });
            return true;
          }
          return false;
        }
      );

      await seedAuthSession(page);
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      await page.waitForURL("**/onboarding/payment");
      const paymentText = await page.locator("body").innerText();
      assert.equal(paymentText.includes("trial has started"), false);
      passed.push("REG-P3-022");
      assert.equal(pageErrors.length, 0);
      await context.close();
    }

    {
      // REG-P3-023: Pending or failed payment shows no false success message
      let subState = { status: "PAYMENT_FAILED", plan: "CONTRACTOR_PRO", billingCycle: "MONTHLY" };
      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async (route) => {
          const url = route.request().url();
          if (url.includes("/subscriptions/current")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: subState }),
            });
            return true;
          }
          return false;
        }
      );

      await seedAuthSession(page);
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      const failedText = await page.locator("main").innerText();
      assert.ok(failedText.includes("Payment Could Not Be Confirmed"));
      assert.equal(failedText.includes("trial has started"), false);
      assert.equal(failedText.includes("subscription is active"), false);

      subState = { status: "PENDING", plan: "CONTRACTOR_PRO", billingCycle: "MONTHLY" };
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      const pendingText = await page.locator("main").innerText();
      assert.ok(pendingText.includes("Payment Pending Confirmation"));
      assert.equal(pendingText.includes("trial has started"), false);
      passed.push("REG-P3-023");
      assert.equal(pageErrors.length, 0);
      await context.close();
    }

    {
      // REG-P3-024: Expired session redirects cleanly to /login
      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async (route) => {
          const url = route.request().url();
          if (url.includes("/auth/profile") || url.includes("/auth/refresh-token") || url.includes("/subscriptions/current")) {
            await route.fulfill({
              status: 401,
              contentType: "application/json",
              body: JSON.stringify({ success: false, message: "Token expired" }),
            });
            return true;
          }
          return false;
        }
      );

      await seedAuthSession(page, { token: makeJwt(-600), user: MOCK_USER, refreshToken: "expired-refresh" });
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      await page.waitForURL("**/login");
      const tokenAfter = await page.evaluate(() => localStorage.getItem("token"));
      assert.equal(tokenAfter, null, "REG-P3-024: Expired session token must be cleared");
      passed.push("REG-P3-024");
      assert.equal(pageErrors.length, 0);
      await context.close();
    }

    {
      // REG-P3-027: Subscription API failure shows recoverable error + Retry, never false success
      let failSub = true;
      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async (route) => {
          const url = route.request().url();
          if (url.includes("/subscriptions/current")) {
            if (failSub) {
              await route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({ success: false, message: "Service unavailable" }),
              });
            } else {
              await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({ success: true, data: ACTIVE_TRIAL_SUB }),
              });
            }
            return true;
          }
          if (url.includes("/subscription-plans/public")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: [DEFAULT_PUBLIC_PLAN] }),
            });
            return true;
          }
          return false;
        }
      );

      await seedAuthSession(page);
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle" });
      const errText = await page.locator("main").innerText();
      assert.ok(errText.includes("could not verify your subscription status"));
      assert.equal(errText.includes("trial has started"), false);

      failSub = false;
      await page.getByRole("button", { name: /Retry/i }).click();
      await page.getByText("Welcome to Contractor Pro!").waitFor({ state: "visible" });
      passed.push("REG-P3-027");
      assert.equal(pageErrors.length, 0);
      await context.close();
    }

    {
      // REG-P3-031: Price change during 5-min frontend cache window requires refreshed price + user confirmation
      let currentCatalogPrice = 2000;
      let orderCreateCount = 0;

      const { context, page, pageErrors } = await createContextWithRoutes(
        browser,
        { width: 390, height: 844 },
        async (route) => {
          const url = route.request().url();
          if (url.includes("/subscription-plans/public")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({
                success: true,
                data: [{ ...DEFAULT_PUBLIC_PLAN, monthlyPrice: currentCatalogPrice }],
              }),
            });
            return true;
          }
          if (url.includes("/subscriptions/current")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: ACTIVE_TRIAL_SUB }),
            });
            return true;
          }
          if (url.includes("/subscription-payments/orders")) {
            orderCreateCount += 1;
            await route.fulfill({
              status: 201,
              contentType: "application/json",
              body: JSON.stringify({
                success: true,
                data: {
                  providerOrderId: "ORDER_CACHE_TEST",
                  amount: currentCatalogPrice,
                  currency: "INR",
                  billingCycle: "MONTHLY",
                  testMode: true,
                },
              }),
            });
            return true;
          }
          return false;
        }
      );

      await seedAuthSession(page);
      await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
      await page.getByText("₹2,000", { exact: true }).waitFor({ state: "visible" });

      // Navigate to /checkout using the cached ₹2,000 plan
      await page.getByRole("button", { name: /Subscribe Monthly/i }).click();
      await page.waitForURL("**/checkout");
      await page.getByRole("button", { name: /Pay ₹2,000/i }).waitFor({ state: "visible" });

      // Catalog changes on server during 5-min cache window
      currentCatalogPrice = 2500;
      await page.getByRole("button", { name: /Pay ₹2,000/i }).click();

      await page.getByText(/Subscription pricing has been updated to ₹2,500\/month/i).waitFor({ state: "visible" });
      assert.equal(orderCreateCount, 0, "REG-P3-031: Must not create order before customer confirms updated price");
      await page.getByRole("button", { name: /Pay ₹2,500/i }).waitFor({ state: "visible" });

      // Confirm updated price
      await page.getByRole("button", { name: /Pay ₹2,500/i }).click();
      await page.waitForURL("**/onboarding/success");
      assert.equal(orderCreateCount, 1);
      passed.push("REG-P3-031");
      assert.equal(pageErrors.length, 0);
      await context.close();
    }

    assert.equal(passed.length, 31, `Expected 31 test IDs, got ${passed.length}: ${passed.join(", ")}`);
    console.log(`PASS: All ${passed.length} Phase 3 regression tests passed (${passed.sort().join(", ")})`);
  } finally {
    if (browser) await browser.close();
    previewProc.kill("SIGTERM");
  }
};

run().catch((err) => {
  console.error("Phase 3 E2E tests failed:", err);
  process.exit(1);
});
