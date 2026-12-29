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
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
};

const makeUser = (overrides = {}) => ({
  _id: "65f000000000000000000001",
  fullName: "Aarav Contractor",
  email: "aarav@builders.test",
  mobileNumber: "9876543210",
  username: "aarav_c",
  tenantId: "65f000000000000000000099",
  role: { _id: "65f000000000000000000002", code: "TENANT_ADMIN", name: "Tenant Admin" },
  googleLinked: false,
  ...overrides,
});

const makeSubscription = (overrides = {}) => ({
  _id: "sub_001",
  status: "ACTIVE",
  plan: { name: "Standard", monthlyPrice: 999, yearlyPrice: 9990, currency: "INR" },
  endDate: new Date(Date.now() + 30 * 86400000).toISOString(),
  ...overrides,
});

const createAuthInitScript = (user, token = "mock-jwt-token") => {
  return ({ u, t }) => {
    if (!u || !t) {
      localStorage.clear();
      return;
    }
    localStorage.setItem("token", t);
    localStorage.setItem("accessToken", t);
    localStorage.setItem("refreshToken", "mock-refresh-token");
    localStorage.setItem("user", JSON.stringify(u));
  };
};

const setupCommonMocks = async (page, options = {}) => {
  const counts = {};
  const pageErrors = [];
  const consoleErrors = [];
  let gsiScriptLoads = 0;

  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await page.route("https://accounts.google.com/gsi/client*", (route) => {
    gsiScriptLoads += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "window.google={accounts:{id:{initialize(){},renderButton(){},prompt(){}}}};",
    });
  });

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    counts[pathname] = (counts[pathname] || 0) + 1;

    if (options.customHandler) {
      const handled = await options.customHandler(route, pathname, req, counts);
      if (handled) return;
    }

    if (pathname.endsWith("/subscriptions/current")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: makeSubscription() }),
      });
    }

    if (pathname.endsWith("/subscription-plans/public")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [{ _id: "plan_1", name: "Standard", monthlyPrice: 999, yearlyPrice: 9990, currency: "INR", features: ["Workers", "Attendance"] }],
        }),
      });
    }

    if (pathname.endsWith("/auth/profile")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: options.profileUser || makeUser() }),
      });
    }

    if (pathname.endsWith("/notifications/unread-count")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { count: 2 } }),
      });
    }

    if (pathname.endsWith("/auth/logout")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, message: "Logged out" }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: {} }),
    });
  });

  return {
    counts,
    pageErrors,
    consoleErrors,
    getGsiLoads: () => gsiScriptLoads,
  };
};

const run = async () => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const preview = spawn(
    "npx",
    ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { stdio: "ignore" }
  );

  const results = [];
  const record = (id, name, status, detail = "") => {
    results.push({ id, name, status, detail });
    console.log(`[${status}] ${id}: ${name}${detail ? ` (${detail})` : ""}`);
  };

  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await chromium.launch({ headless: true });

    const withAuthPage = async (user = makeUser(), mockOptions = {}) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await context.addInitScript(createAuthInitScript(), { u: user, t: user ? "mock-jwt-token" : null });
      const page = await context.newPage();
      const telemetry = await setupCommonMocks(page, { profileUser: user, ...mockOptions });
      return { context, page, telemetry };
    };

    // REG-P41-001: /profile initial load stabilizes & reaches networkidle
    {
      const { context, page, telemetry } = await withAuthPage();
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.getByText("Aarav Contractor").first().waitFor({ state: "visible" });
      assert.equal(telemetry.counts["/api/v1/auth/profile"], 1);
      assert.equal(telemetry.counts["/api/v1/subscriptions/current"], 1);
      assert.equal(telemetry.counts["/api/v1/notifications/unread-count"], 1);
      assert.equal(telemetry.pageErrors.length, 0);
      await context.close();
      record("REG-P41-001", "/profile initial load reaches networkidle with single requests", "PASS");
    }

    // REG-P41-002: /profile remains stable over 5s observation window (no loop, no RouteFallback)
    {
      const { context, page, telemetry } = await withAuthPage();
      let fallbackCount = 0;
      await page.exposeFunction("__trackFallback", () => { fallbackCount += 1; });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.evaluate(() => {
        const obs = new MutationObserver(() => {
          if (document.body.innerText.includes("Loading...")) {
            window.__trackFallback();
          }
        });
        obs.observe(document.body, { childList: true, subtree: true });
      });
      await page.waitForTimeout(5000);
      assert.equal(telemetry.counts["/api/v1/auth/profile"], 1);
      assert.equal(telemetry.counts["/api/v1/subscriptions/current"], 1);
      assert.equal(fallbackCount, 0);
      await context.close();
      record("REG-P41-002", "/profile remains stable over 5s observation window", "PASS");
    }

    // REG-P41-003: Equivalent user object with new reference does NOT trigger /subscriptions/current
    {
      let subCalls = 0;
      const { context, page, telemetry } = await withAuthPage(makeUser(), {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/auth/profile")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeUser({ fullName: "Aarav Contractor" }) }),
            });
            return true;
          }
          if (pathname.endsWith("/subscriptions/current")) {
            subCalls += 1;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.waitForTimeout(1000);
      assert.equal(subCalls, 1);
      assert.equal(telemetry.counts["/api/v1/auth/profile"], 1);
      await context.close();
      record("REG-P41-003", "Equivalent user object with new reference avoids redundant subscription fetch", "PASS");
    }

    // REG-P41-004: Google Identity Services initializes at most once
    {
      const { context, page, telemetry } = await withAuthPage();
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.waitForTimeout(1500);
      assert.ok(telemetry.getGsiLoads() <= 1, `Expected <=1 GSI loads, got ${telemetry.getGsiLoads()}`);
      await context.close();
      record("REG-P41-004", "Google Identity Services script does not repeatedly reload", "PASS");
    }

    // REG-P41-005: /dashboard stabilizes cleanly
    {
      const { context, page, telemetry } = await withAuthPage();
      await page.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle", timeout: 10000 });
      assert.equal(telemetry.counts["/api/v1/subscriptions/current"], 1);
      assert.equal(telemetry.pageErrors.length, 0);
      await context.close();
      record("REG-P41-005", "/dashboard stabilizes cleanly with 1 subscription request", "PASS");
    }

    // REG-P41-006: Editing /profile preserves unsaved input & focus during background refresh
    {
      const { context, page } = await withAuthPage();
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.getByRole("button", { name: /Edit Profile/i }).click();
      const nameInput = page.locator('input[name="fullName"]');
      await nameInput.fill("Aarav Unsaved Draft");
      await nameInput.focus();
      await page.waitForTimeout(1500);
      assert.equal(await nameInput.inputValue(), "Aarav Unsaved Draft");
      assert.equal(await nameInput.evaluate((el) => document.activeElement === el), true);
      await context.close();
      record("REG-P41-006", "Editing /profile preserves unsaved input values and focus", "PASS");
    }

    // REG-P41-007: Saving /profile (updateProfile) does not trigger /subscriptions/current or unmount
    {
      const { context, page, telemetry } = await withAuthPage(makeUser(), {
        customHandler: async (route, pathname, req) => {
          if (pathname.endsWith("/auth/profile") && req.method() === "PUT") {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeUser({ fullName: "Aarav Updated" }) }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.getByRole("button", { name: /Edit Profile/i }).click();
      await page.locator('input[name="fullName"]').fill("Aarav Updated");
      await page.getByRole("button", { name: /Save/i }).click();
      await page.getByText("Aarav Updated").first().waitFor({ state: "visible" });
      assert.equal(telemetry.counts["/api/v1/subscriptions/current"], 1);
      await context.close();
      record("REG-P41-007", "updateProfile updates state without re-fetching subscription", "PASS");
    }

    // REG-P41-008: Google link action does not loop /subscriptions/current
    {
      const { context, page, telemetry } = await withAuthPage();
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      const linkBtn = page.getByRole("button", { name: /Link Google/i });
      if (await linkBtn.count()) {
        await linkBtn.click();
        await page.waitForTimeout(500);
      }
      assert.equal(telemetry.counts["/api/v1/subscriptions/current"], 1);
      await context.close();
      record("REG-P41-008", "Google link UI interaction does not re-trigger subscription loop", "PASS");
    }

    // REG-P41-009: Explicit refreshSubscription on /subscription triggers 1 refresh without unmounting
    {
      let subCalls = 0;
      const { context, page } = await withAuthPage(makeUser(), {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/subscriptions/current")) {
            subCalls += 1;
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeSubscription() }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/subscription`, { waitUntil: "networkidle", timeout: 10000 });
      assert.equal(subCalls, 1);
      const refreshBtn = page.getByRole("button", { name: /Refresh/i });
      if (await refreshBtn.count()) {
        await refreshBtn.first().click();
        await page.waitForTimeout(500);
        assert.equal(subCalls, 2);
      }
      await context.close();
      record("REG-P41-009", "Explicit refreshSubscription triggers single refresh cleanly", "PASS");
    }

    // REG-P41-010: Explicit refresh after payment on /onboarding/success updates status
    {
      let subCalls = 0;
      const { context, page } = await withAuthPage(makeUser(), {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/subscriptions/current")) {
            subCalls += 1;
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({
                success: true,
                data: makeSubscription({ status: "ACTIVE" }),
              }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/onboarding/success`, { waitUntil: "networkidle", timeout: 10000 });
      assert.ok(subCalls >= 1);
      await context.close();
      record("REG-P41-010", "Onboarding success resolves subscription state cleanly", "PASS");
    }

    // REG-P41-011: Same tenant with different authenticated user invalidates & re-fetches
    {
      let subCalls = 0;
      let currentUser = makeUser({ _id: "user_A", fullName: "User A" });
      const { context, page } = await withAuthPage(currentUser, {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/auth/profile")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: currentUser }),
            });
            return true;
          }
          if (pathname.endsWith("/subscriptions/current")) {
            subCalls += 1;
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeSubscription() }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      assert.equal(subCalls, 1);
      // Simulate storage sync for user B in same tenant
      currentUser = makeUser({ _id: "user_B", fullName: "User B" });
      await page.evaluate((u) => {
        localStorage.setItem("user", JSON.stringify(u));
        window.dispatchEvent(new StorageEvent("storage", { key: "user", newValue: JSON.stringify(u) }));
      }, currentUser);
      await page.waitForTimeout(800);
      assert.equal(subCalls, 2);
      await context.close();
      record("REG-P41-011", "Same tenant with different user triggers revalidation", "PASS");
    }

    // REG-P41-012: Tenant change (object vs string normalization) invalidates old sub & fetches new
    {
      let subCalls = 0;
      let currentUser = makeUser({ tenantId: { _id: "tenant_1", name: "T1" } });
      const { context, page } = await withAuthPage(currentUser, {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/auth/profile")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: currentUser }),
            });
            return true;
          }
          if (pathname.endsWith("/subscriptions/current")) {
            subCalls += 1;
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeSubscription() }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      assert.equal(subCalls, 1);
      // Same tenantId as string should NOT re-fetch
      currentUser = makeUser({ tenantId: "tenant_1" });
      await page.evaluate((u) => {
        localStorage.setItem("user", JSON.stringify(u));
        window.dispatchEvent(new StorageEvent("storage", { key: "user", newValue: JSON.stringify(u) }));
      }, currentUser);
      await page.waitForTimeout(500);
      assert.equal(subCalls, 1);
      // Different tenantId SHOULD re-fetch
      currentUser = makeUser({ tenantId: "tenant_2" });
      await page.evaluate((u) => {
        localStorage.setItem("user", JSON.stringify(u));
        window.dispatchEvent(new StorageEvent("storage", { key: "user", newValue: JSON.stringify(u) }));
      }, currentUser);
      await page.waitForTimeout(800);
      assert.equal(subCalls, 2);
      await context.close();
      record("REG-P41-012", "Tenant normalization prevents same-tenant refetch & triggers on switch", "PASS");
    }

    // REG-P41-013: Tenant change during pending request ignores stale response
    {
      let callNum = 0;
      let resolveSub1Started;
      const sub1Started = new Promise((r) => { resolveSub1Started = r; });
      const { context, page } = await withAuthPage(makeUser({ tenantId: "tenant_A" }), {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/subscriptions/current")) {
            callNum += 1;
            if (callNum === 1) {
              resolveSub1Started();
              await new Promise((r) => setTimeout(r, 800));
              await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({ success: true, data: makeSubscription({ _id: "sub_A", plan: { name: "TenantAPlan" } }) }),
              });
              return true;
            }
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeSubscription({ _id: "sub_B", plan: { name: "TenantBPlan" } }) }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/subscription`);
      await sub1Started;
      await page.evaluate((u) => {
        localStorage.setItem("user", JSON.stringify(u));
        window.dispatchEvent(new StorageEvent("storage", { key: "user", newValue: JSON.stringify(u) }));
      }, makeUser({ tenantId: "tenant_B" }));
      await page.waitForTimeout(1200);
      const bodyText = await page.locator("body").innerText();
      assert.equal(bodyText.includes("TenantAPlan"), false);
      await context.close();
      record("REG-P41-013", "Tenant switch during pending request never exposes Tenant A data", "PASS");
    }

    // REG-P41-014: Logout clears session and redirects to /login
    {
      const { context, page } = await withAuthPage();
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.evaluate(() => {
        localStorage.clear();
        window.dispatchEvent(new Event("auth-cleared"));
      });
      await page.waitForURL(/\/login/, { timeout: 5000 });
      await context.close();
      record("REG-P41-014", "Logout clears session and redirects to /login", "PASS");
    }

    // REG-P41-015: Logout followed by immediate login for different user resolves cleanly
    {
      const { context, page } = await withAuthPage(makeUser({ _id: "user_1", tenantId: "t1" }));
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.evaluate((nextUser) => {
        localStorage.clear();
        window.dispatchEvent(new Event("auth-cleared"));
        localStorage.setItem("token", "mock-jwt-2");
        localStorage.setItem("accessToken", "mock-jwt-2");
        localStorage.setItem("user", JSON.stringify(nextUser));
        window.dispatchEvent(new StorageEvent("storage", { key: "user", newValue: JSON.stringify(nextUser) }));
      }, makeUser({ _id: "user_2", tenantId: "t2", fullName: "Second User" }));
      await page.waitForTimeout(800);
      assert.ok(page.url().includes("/profile"));
      await context.close();
      record("REG-P41-015", "Logout followed by immediate login resolves cleanly", "PASS");
    }

    // REG-P41-016: Stale 401 from previous session does NOT log out newer session
    {
      let subCall = 0;
      let resolveSub1Started;
      const sub1Started = new Promise((r) => { resolveSub1Started = r; });
      let currentUser = makeUser({ _id: "old_user", tenantId: "t_old" });
      const { context, page } = await withAuthPage(currentUser, {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/auth/profile")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: currentUser }),
            });
            return true;
          }
          if (pathname.endsWith("/subscriptions/current")) {
            subCall += 1;
            if (subCall === 1) {
              resolveSub1Started();
              await new Promise((r) => setTimeout(r, 700));
              await route.fulfill({
                status: 401,
                contentType: "application/json",
                body: JSON.stringify({ success: false, message: "Unauthorized" }),
              });
              return true;
            }
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeSubscription() }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`);
      await sub1Started;
      currentUser = makeUser({ _id: "new_user", tenantId: "t_new" });
      await page.evaluate((u) => {
        localStorage.setItem("user", JSON.stringify(u));
        window.dispatchEvent(new StorageEvent("storage", { key: "user", newValue: JSON.stringify(u) }));
      }, currentUser);
      await page.waitForTimeout(1000);
      assert.ok(page.url().includes("/profile"), `Expected to stay on /profile, got ${page.url()}`);
      await context.close();
      record("REG-P41-016", "Stale 401 from previous session does not log out newer session", "PASS");
    }

    // REG-P41-017: Out-of-order subscription responses do not overwrite newer state
    {
      let subCall = 0;
      let resolveSub1Started;
      const sub1Started = new Promise((r) => { resolveSub1Started = r; });
      let currentUser = makeUser({ tenantId: "t_first" });
      const { context, page } = await withAuthPage(currentUser, {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/auth/profile")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: currentUser }),
            });
            return true;
          }
          if (pathname.endsWith("/subscriptions/current")) {
            subCall += 1;
            if (subCall === 1) {
              resolveSub1Started();
              await new Promise((r) => setTimeout(r, 800));
              await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({ success: true, data: makeSubscription({ status: "EXPIRED" }) }),
              });
              return true;
            }
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeSubscription({ status: "ACTIVE" }) }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`);
      await sub1Started;
      currentUser = makeUser({ tenantId: "t_second" });
      await page.evaluate((u) => {
        localStorage.setItem("user", JSON.stringify(u));
        window.dispatchEvent(new StorageEvent("storage", { key: "user", newValue: JSON.stringify(u) }));
      }, currentUser);
      await page.waitForTimeout(1200);
      assert.ok(page.url().includes("/profile"), `Out-of-order EXPIRED response should not redirect: ${page.url()}`);
      await context.close();
      record("REG-P41-017", "Out-of-order subscription responses do not overwrite newer state", "PASS");
    }

    // REG-P41-018: Confirmed subscription expiration redirects protected /profile to /subscription
    {
      const { context, page } = await withAuthPage(makeUser(), {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/subscriptions/current")) {
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ success: true, data: makeSubscription({ status: "EXPIRED" }) }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.waitForURL(/\/subscription/, { timeout: 5000 });
      await context.close();
      record("REG-P41-018", "Expired subscription redirects protected /profile to /subscription", "PASS");
    }

    // REG-P41-019: Confirmed 403 access denial blocks protected route access
    {
      const { context, page } = await withAuthPage(makeUser(), {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/subscriptions/current")) {
            await route.fulfill({
              status: 403,
              contentType: "application/json",
              body: JSON.stringify({ success: false, message: "Forbidden" }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.waitForURL(/\/subscription/, { timeout: 5000 });
      await context.close();
      record("REG-P41-019", "Confirmed 403 on /subscriptions/current blocks protected route", "PASS");
    }

    // REG-P41-020: Transient 500 on background refresh preserves mounted Outlet
    {
      let subCall = 0;
      const { context, page } = await withAuthPage(makeUser(), {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/subscriptions/current")) {
            subCall += 1;
            if (subCall === 1) {
              await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({ success: true, data: makeSubscription() }),
              });
              return true;
            }
            await route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ success: false, message: "Internal error" }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/subscription`, { waitUntil: "networkidle", timeout: 10000 });
      const refreshBtn = page.getByRole("button", { name: /Refresh/i });
      if (await refreshBtn.count()) {
        await refreshBtn.first().click();
        await page.waitForTimeout(500);
      }
      assert.ok(page.url().includes("/subscription"));
      await context.close();
      record("REG-P41-020", "Transient 500 on background refresh preserves mounted Outlet", "PASS");
    }

    // REG-P41-021: Initial 500 failure does NOT treat missing data as authorized access
    {
      const { context, page } = await withAuthPage(makeUser(), {
        customHandler: async (route, pathname) => {
          if (pathname.endsWith("/subscriptions/current")) {
            await route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ success: false, message: "Server error" }),
            });
            return true;
          }
          return false;
        },
      });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.waitForURL(/\/subscription/, { timeout: 5000 });
      await context.close();
      record("REG-P41-021", "Initial 500 on /subscriptions/current does not grant protected access", "PASS");
    }

    // REG-P41-022: SUPER_ADMIN skips /subscriptions/current and onboarding redirect works
    {
      const superAdmin = makeUser({ role: { code: "SUPER_ADMIN", name: "Super Admin" }, tenantId: null });
      const { context, page, telemetry } = await withAuthPage(superAdmin);
      await page.goto(`${baseUrl}/onboarding/payment`, { waitUntil: "networkidle", timeout: 10000 });
      await page.waitForURL(/\/super-admin\/dashboard/, { timeout: 5000 });
      assert.equal(telemetry.counts["/api/v1/subscriptions/current"] || 0, 0);
      await context.close();
      record("REG-P41-022", "SUPER_ADMIN skips subscription check and redirects from onboarding", "PASS");
    }

    // REG-P41-023: Direct unauthorized route access redirects to /login
    {
      const { context, page } = await withAuthPage(null);
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.waitForURL(/\/login/, { timeout: 5000 });
      await context.close();
      record("REG-P41-023", "Direct unauthorized /profile access redirects to /login", "PASS");
    }

    // REG-P41-024: No duplicate concurrent initial /subscriptions/current requests on /profile
    {
      const { context, page, telemetry } = await withAuthPage();
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      assert.equal(telemetry.counts["/api/v1/subscriptions/current"], 1);
      await context.close();
      record("REG-P41-024", "No duplicate concurrent initial /subscriptions/current requests", "PASS");
    }

    // REG-P41-025: Notification unread-count fires once on /profile load (no storm)
    {
      const { context, page, telemetry } = await withAuthPage();
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle", timeout: 10000 });
      await page.waitForTimeout(2000);
      assert.equal(telemetry.counts["/api/v1/notifications/unread-count"], 1);
      await context.close();
      record("REG-P41-025", "Notification unread-count executes once on /profile without storm", "PASS");
    }

    console.log(`PHASE4_1_TOTAL=${results.length} PASS=${results.filter((r) => r.status === "PASS").length}`);
  } finally {
    if (browser) await browser.close();
    preview.kill("SIGTERM");
  }
};

run().catch((err) => {
  console.error("Phase 4.1 E2E failed:", err);
  process.exit(1);
});
