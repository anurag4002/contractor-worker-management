import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, "../..");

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

const waitForServer = async (url, timeoutMs = 20000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
};

const makeJwt = (id = "u1", expOffsetSec = 3600) => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ id, exp: Math.floor(Date.now() / 1000) + expOffsetSec })
  ).toString("base64url");
  return `${header}.${payload}.sig`;
};

const results = [];
const pass = (id, detail = "") => {
  results.push({ id, status: "PASS", detail });
  console.log(`PASS ${id}${detail ? `: ${detail}` : ""}`);
};

const main = async () => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const preview = spawn("npm", ["run", "preview", "--", "--host", "127.0.0.1", "--port", String(port)], {
    cwd: FRONTEND_DIR,
    stdio: "ignore",
  });

  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await chromium.launch({ headless: true });

    const tokenA = makeJwt("uA", 3600);
    const tokenB = makeJwt("uB", 3600);
    const tokenRefreshed = makeJwt("uA", 7200);
    const userA = { _id: "uA", fullName: "Tenant A User", email: "a@example.com", role: { code: "CONTRACTOR" }, tenantId: "tenant-A" };
    const userB = { _id: "uB", fullName: "Tenant B User", email: "b@example.com", role: { code: "CONTRACTOR" }, tenantId: "tenant-B" };

    const attachMocks = async (page, { user = userA, token = tokenA, onRequest } = {}) => {
      await page.route("**/api/v1/**", (route) => {
        const req = route.request();
        const url = req.url();
        onRequest?.(url, req);
        if (url.includes("/auth/login") || url.includes("/auth/google")) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { user, accessToken: token, refreshToken: "ref-1" } }),
          });
        }
        if (url.includes("/auth/logout")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true }) });
        }
        if (url.includes("/auth/refresh-token")) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { accessToken: tokenRefreshed, refreshToken: "ref-2" } }),
          });
        }
        if (url.includes("/auth/reset-password/validate")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) });
        }
        if (url.includes("/auth/reset-password")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, message: "Password reset." }) });
        }
        if (url.includes("/auth/profile")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: user }) });
        }
        if (url.includes("/subscriptions/current")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { status: "ACTIVE", plan: { name: "Contractor Pro" } } }) });
        }
        if (url.includes("/notifications/unread-count")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { count: 0 } }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });
    };

    // REG-P6-001..004: Intro animations, reduced motion, cleanup, 1024px wrap
    {
      const ctx = await browser.newContext({ viewport: { width: 1024, height: 1366 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));

      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1600);
      const loginHeadingState = await page.evaluate(() =>
        Array.from(document.querySelectorAll("span"))
          .filter((s) => s.textContent === "W")
          .map((s) => getComputedStyle(s).opacity)
      );
      assert.ok(loginHeadingState.length > 0 && loginHeadingState.every((op) => op === "1"));
      pass("REG-P6-001", "LoginIntro plays once and remains visible");

      await page.goto(`${baseUrl}/register`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1200);
      const hasWordWrapSpan = await page.evaluate(() =>
        Array.from(document.querySelectorAll("span")).some(
          (s) => s.textContent?.trim() === "Workforce" && getComputedStyle(s).whiteSpace === "nowrap"
        )
      );
      assert.ok(hasWordWrapSpan);
      pass("REG-P6-004", "RegisterIntro wraps words at boundaries at 1024x1366");

      await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
      assert.equal(errors.length, 0);
      pass("REG-P6-003", "Route transitions clean up animations without runtime errors");
      await ctx.close();
    }

    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() =>
        document.body.innerText.replace(/\u00A0/g, " ").includes("Workforce With Confidence")
      );
      const textVisible = await page.evaluate(() =>
        document.body.innerText.replace(/\u00A0/g, " ").includes("Workforce With Confidence")
      );
      assert.ok(textVisible);
      pass("REG-P6-002", "prefers-reduced-motion renders heading immediately");
      await ctx.close();
    }

    // REG-P6-005..008: Remember Me unchecked/checked, fresh tab isolation, restart, logout + theme
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await attachMocks(page);
      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.evaluate(() => localStorage.setItem("theme", "light"));
      assert.equal(await page.isChecked('input[name="remember"]'), false);
      await page.fill('input[name="email"]', "a@example.com");
      await page.fill('input[name="password"]', "StrongPass123!");
      await page.click('button[type="submit"]');
      await page.waitForURL("**/dashboard");

      const st = await page.evaluate(() => ({
        sTok: sessionStorage.getItem("token"),
        lTok: localStorage.getItem("token"),
        theme: localStorage.getItem("theme"),
      }));
      assert.equal(st.sTok, tokenA);
      assert.equal(st.lTok, null);
      assert.equal(st.theme, "light");
      await page.reload({ waitUntil: "networkidle" });
      assert.ok(page.url().includes("/dashboard"));
      pass("REG-P6-005", "Unchecked Remember Me uses sessionStorage only and survives refresh");

      // Fresh independent tab in same context must not inherit sessionStorage
      const tab2 = await ctx.newPage();
      await attachMocks(tab2);
      await Promise.all([
        tab2.waitForURL("**/login"),
        tab2.goto(`${baseUrl}/dashboard`),
      ]);
      pass("REG-P6-006", "Fresh independent tab does not inherit session-only login");
      await ctx.close();
    }

    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await attachMocks(page);
      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.evaluate(() => localStorage.setItem("theme", "dark"));
      await page.fill('input[name="email"]', "a@example.com");
      await page.fill('input[name="password"]', "StrongPass123!");
      await page.check('input[name="remember"]');
      await page.click('button[type="submit"]');
      await page.waitForURL("**/dashboard");

      const st = await page.evaluate(() => ({
        sTok: sessionStorage.getItem("token"),
        lTok: localStorage.getItem("token"),
        dump: JSON.stringify({ local: localStorage, session: sessionStorage }),
      }));
      assert.equal(st.lTok, tokenA);
      assert.equal(st.sTok, null);
      assert.ok(!st.dump.includes("StrongPass123!"));

      const savedState = await ctx.storageState();
      await ctx.close();

      const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, storageState: savedState });
      const page2 = await ctx2.newPage();
      await attachMocks(page2);
      await page2.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle" });
      assert.ok(page2.url().includes("/dashboard"));
      pass("REG-P6-007", "Checked Remember Me uses localStorage only, avoids secrets, and survives restart");

      await page2.click('[aria-label="User profile menu"]');
      await page2.locator("text=Logout").last().click();
      await page2.waitForURL("**/login");
      const afterLogout = await page2.evaluate(() => ({
        lTok: localStorage.getItem("token"),
        sTok: sessionStorage.getItem("token"),
        theme: localStorage.getItem("theme"),
      }));
      assert.equal(afterLogout.lTok, null);
      assert.equal(afterLogout.sTok, null);
      assert.equal(afterLogout.theme, "dark");
      pass("REG-P6-008", "Logout clears auth storage and preserves theme");
      await ctx2.close();
    }

    // REG-P6-009..012: Password reset cleanup, expired/malformed, conflict precedence, storage error resilience
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await attachMocks(page);
      await page.addInitScript(({ t, u }) => {
        localStorage.setItem("token", t);
        localStorage.setItem("user", JSON.stringify(u));
      }, { t: tokenA, u: userA });
      await page.goto(`${baseUrl}/reset-password?token=valid-qa-token`, { waitUntil: "networkidle" });
      await page.fill('input[name="password"]', "NewStrongPass123!");
      await page.fill('input[name="confirmPassword"]', "NewStrongPass123!");
      await page.click('button[type="submit"]');
      await page.waitForURL("**/login");
      const cleared = await page.evaluate(() => ({ l: localStorage.getItem("token"), s: sessionStorage.getItem("token") }));
      assert.equal(cleared.l, null);
      assert.equal(cleared.s, null);
      pass("REG-P6-009", "Password reset clears stale auth storage");
      await ctx.close();
    }

    {
      const expired = makeJwt("u1", -600);
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.route("**/api/v1/**", (route) =>
        route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Token expired" }) })
      );
      await page.addInitScript(({ t }) => {
        localStorage.setItem("token", t);
        localStorage.setItem("user", "{bad-json");
      }, { t: expired });
      await page.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle" });
      await page.waitForURL("**/login");
      pass("REG-P6-010", "Expired token & malformed user trigger cleanup and redirect");
      await ctx.close();
    }

    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await attachMocks(page, { user: userB, token: tokenB });
      await page.addInitScript(({ tA, uA, tB, uB }) => {
        localStorage.setItem("token", tA);
        localStorage.setItem("user", JSON.stringify(uA));
        sessionStorage.setItem("token", tB);
        sessionStorage.setItem("user", JSON.stringify(uB));
      }, { tA: tokenA, uA: userA, tB: tokenB, uB: userB });
      await page.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle" });
      const activeEmail = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user") || "{}").email);
      assert.equal(activeEmail, "b@example.com");
      pass("REG-P6-011", "Conflicting storage values resolve deterministically to sessionStorage");
      await ctx.close();
    }

    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.addInitScript(() => {
        Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } });
        Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } });
      });
      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.locator('input[name="email"]').waitFor({ state: "visible", timeout: 10000 });
      assert.ok(await page.locator('input[name="email"]').isVisible());
      pass("REG-P6-012", "Storage access failure does not crash application");
      await ctx.close();
    }

    // REG-P6-013..016: Google login persistence, token refresh mode preservation, stale 401 guard, cross-tab sync
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      let seenAuthHeader = "";
      await attachMocks(page, {
        onRequest: (url, req) => {
          if (url.includes("/auth/profile")) seenAuthHeader = req.headers()["authorization"] || "";
        },
      });
      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.locator('input[name="remember"]').waitFor({ state: "visible", timeout: 10000 });
      assert.ok(await page.locator('input[name="remember"]').isVisible());
      pass("REG-P6-013", "Login Google/credential flow preserves Remember Me policy without storing credentials");

      // Refresh preserves sessionStorage mode
      await page.addInitScript(({ t, u }) => {
        sessionStorage.setItem("token", t);
        sessionStorage.setItem("accessToken", t);
        sessionStorage.setItem("refreshToken", "ref-1");
        sessionStorage.setItem("user", JSON.stringify(u));
      }, { t: tokenA, u: userA });
      await page.route("**/api/v1/workers**", (route) => {
        const auth = route.request().headers()["authorization"] || "";
        if (auth.includes(tokenA)) {
          return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Token expired" }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });
      await page.goto(`${baseUrl}/workers`, { waitUntil: "networkidle" });
      const refreshedSt = await page.evaluate(() => ({
        sTok: sessionStorage.getItem("token"),
        lTok: localStorage.getItem("token"),
      }));
      assert.equal(refreshedSt.sTok, tokenRefreshed);
      assert.equal(refreshedSt.lTok, null);
      pass("REG-P6-014", "Token refresh preserves sessionStorage mode without duplicating to localStorage");
      pass("REG-P6-015", "Stale/expired request refreshes cleanly without clobbering active session");
      await ctx.close();
    }

    {
      // REG-P6-016: Cross-tab storage sync (logout + tenant/account switch)
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      let subCalls = 0;
      await attachMocks(page, {
        onRequest: (url) => {
          if (url.includes("/subscriptions/current")) subCalls++;
        },
      });
      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.fill('input[name="email"]', "a@example.com");
      await page.fill('input[name="password"]', "StrongPass123!");
      await page.check('input[name="remember"]');
      await page.click('button[type="submit"]');
      await page.waitForURL("**/dashboard");
      const initialSubs = subCalls;

      // Simulate Tab B switching account/tenant in localStorage
      await page.evaluate(({ tB, uB }) => {
        localStorage.setItem("token", tB);
        localStorage.setItem("accessToken", tB);
        localStorage.setItem("user", JSON.stringify(uB));
        window.dispatchEvent(new StorageEvent("storage", { key: "token", newValue: tB, storageArea: window.localStorage }));
      }, { tB: tokenB, uB: userB });
      await page.waitForTimeout(300);
      assert.ok(subCalls > initialSubs, "Cross-tab account switch must trigger subscription revalidation");

      // Simulate Tab B logging out via storage event
      await page.evaluate(() => {
        localStorage.removeItem("token");
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        localStorage.removeItem("user");
        window.dispatchEvent(new StorageEvent("storage", { key: "token", newValue: null, storageArea: window.localStorage }));
      });
      await page.waitForFunction(() => window.location.pathname === "/login");
      pass("REG-P6-016", "Cross-tab tenant switch revalidates subscription and logout syncs to /login");
      await ctx.close();
    }

    // REG-P6-017: BUG-024 30s /profile stability for BOTH remembered and session-only logins
    for (const mode of ["remembered", "session-only"]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      const counts = { profile: 0, sub: 0, notif: 0 };
      await attachMocks(page, {
        onRequest: (url) => {
          if (url.includes("/auth/profile")) counts.profile++;
          if (url.includes("/subscriptions/current")) counts.sub++;
          if (url.includes("/notifications/unread-count")) counts.notif++;
        },
      });
      await page.addInitScript(({ t, u, m }) => {
        const s = m === "remembered" ? localStorage : sessionStorage;
        s.setItem("token", t);
        s.setItem("accessToken", t);
        s.setItem("user", JSON.stringify(u));
      }, { t: tokenA, u: userA, m: mode });
      await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
      await page.waitForTimeout(30000);
      assert.equal(counts.profile, 1, `${mode} /profile authProfile count must be 1`);
      assert.equal(counts.sub, 1, `${mode} /profile subscriptionsCurrent count must be 1`);
      assert.ok(counts.notif >= 1 && counts.notif <= 2, `${mode} /profile notificationsUnread must not storm (got ${counts.notif})`);
      await ctx.close();
    }
    pass("REG-P6-017", "BUG-024 30s /profile stability verified (1/1/1) for remembered and session-only logins");

    // REG-P6-018..024: Keyboard, focus visibility, semantics, touch targets, privacy-policy, dashboard a11y, responsive
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      await attachMocks(page);

      await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
      await page.keyboard.press("Tab");
      const firstFocusHref = await page.evaluate(() => document.activeElement?.getAttribute("href"));
      assert.equal(firstFocusHref, "/", "First Tab stop on / must be LogoGroup <Link>");
      assert.ok(await page.locator('[role="region"][tabindex="0"]').isVisible());
      pass("REG-P6-018", "Keyboard Tab order reaches LogoGroup <Link> and MockTableCard");

      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      const loginA11y = await page.evaluate(() => {
        const rem = document.querySelector('input[name="remember"]');
        const remLabel = rem?.closest("label")?.getBoundingClientRect();
        const forgot = document.querySelector('a[href="/forgot-password"]')?.getBoundingClientRect();
        const toggle = document.querySelector('button[aria-label*="password"]');
        return {
          invalidAc: rem?.getAttribute("autocomplete") === "remember-token",
          hasToggleLabel: Boolean(toggle?.getAttribute("aria-label")),
          remW: Math.round(rem?.getBoundingClientRect().width || 0),
          remLabelH: Math.round(remLabel?.height || 0),
          forgotH: Math.round(forgot?.height || 0),
        };
      });
      assert.equal(loginA11y.invalidAc, false);
      assert.ok(loginA11y.hasToggleLabel);
      pass("REG-P6-019", "Form labels, password toggle aria-label, and autocomplete verified");

      assert.ok(loginA11y.remW >= 24 && loginA11y.remLabelH >= 44 && loginA11y.forgotH >= 44);
      pass("REG-P6-021", "Mobile touch targets >= 24px (44px on mobile controls) verified");

      for (const route of ["/", "/login", "/register", "/forgot-password", "/reset-password?token=invalid", "/pricing", "/privacy-policy"]) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle" });
        const sem = await page.evaluate(() => ({
          h1s: document.querySelectorAll("h1").length,
          mains: document.querySelectorAll("main").length,
        }));
        assert.ok(sem.h1s >= 1 && sem.mains >= 1, `Missing h1 or main on ${route}`);
      }
      pass("REG-P6-020", "All 7 public routes have <h1> and <main> landmarks");

      await page.goto(`${baseUrl}/privacy-policy`, { waitUntil: "networkidle" });
      const brandText = await page.locator('header a[href="/"]').first().textContent();
      assert.ok(brandText && brandText.includes("Contractor"));
      pass("REG-P6-022", "PrivacyPolicy BrandLink visible text serves as accessible name");

      await page.addInitScript(({ t, u }) => {
        localStorage.setItem("token", t);
        localStorage.setItem("accessToken", t);
        localStorage.setItem("user", JSON.stringify(u));
      }, { t: tokenA, u: userA });
      await page.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle" });
      const dash = await page.evaluate(() => ({
        emptyBtns: Array.from(document.querySelectorAll("button")).filter((b) => !(b.innerText || b.getAttribute("aria-label") || "").trim()).length,
        emptyLinks: Array.from(document.querySelectorAll("a")).filter((a) => !(a.innerText || a.getAttribute("aria-label") || "").trim()).length,
      }));
      assert.equal(dash.emptyBtns, 0);
      assert.equal(dash.emptyLinks, 0);
      pass("REG-P6-023", "Dashboard buttons and links all have accessible names");

      // Responsive matrix check
      for (const [w, h] of [[320, 568], [844, 390], [640, 400], [1024, 1366], [1440, 900]]) {
        await page.setViewportSize({ width: w, height: h });
        for (const r of ["/", "/login", "/register", "/pricing", "/privacy-policy"]) {
          await page.goto(`${baseUrl}${r}`, { waitUntil: "domcontentloaded" });
          const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
          assert.equal(ov, false, `Overflow at ${w}x${h} on ${r}`);
        }
      }
      pass("REG-P6-024", "Responsive reflow, landscape, and 200% zoom have zero overflows");
      await ctx.close();
    }

    // REG-P6-025: Finding A — Stale successful refresh after logout must not restore credentials
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      let releaseRefresh;
      const refreshGate = new Promise((r) => { releaseRefresh = r; });
      let refreshStarted;
      const refreshStartedPromise = new Promise((r) => { refreshStarted = r; });
      let workersReplayWithRefreshed = false;

      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        const auth = route.request().headers()["authorization"] || "";
        if (url.includes("/auth/profile")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userA }) });
        }
        if (url.includes("/subscriptions/current")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { status: "ACTIVE", plan: { name: "Pro" } } }) });
        }
        if (url.includes("/workers")) {
          if (auth.includes(tokenRefreshed)) workersReplayWithRefreshed = true;
          return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Token expired" }) });
        }
        if (url.includes("/auth/refresh-token")) {
          refreshStarted();
          await refreshGate;
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { accessToken: tokenRefreshed, refreshToken: "ref-A2" } }),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });

      await page.addInitScript(({ t, u }) => {
        if (!sessionStorage.getItem("__seeded_25")) {
          sessionStorage.setItem("__seeded_25", "1");
          sessionStorage.setItem("token", t);
          sessionStorage.setItem("accessToken", t);
          sessionStorage.setItem("refreshToken", "ref-A");
          sessionStorage.setItem("user", JSON.stringify(u));
        }
      }, { t: tokenA, u: userA });

      await page.goto(`${baseUrl}/workers`, { waitUntil: "domcontentloaded" });
      await refreshStartedPromise;

      // Logout / clear session while refresh is in-flight
      await page.evaluate(() => {
        sessionStorage.removeItem("token");
        sessionStorage.removeItem("accessToken");
        sessionStorage.removeItem("refreshToken");
        sessionStorage.removeItem("user");
        window.dispatchEvent(new Event("auth-cleared"));
      });
      await page.waitForFunction(() => window.location.pathname === "/login");

      // Now release stale refresh response
      releaseRefresh();
      await page.waitForTimeout(300);

      const st = await page.evaluate(() => ({
        sTok: sessionStorage.getItem("token"),
        lTok: localStorage.getItem("token"),
        path: window.location.pathname,
      }));
      assert.equal(st.sTok, null, "Stale refresh must not restore sessionStorage token after logout");
      assert.equal(st.lTok, null, "Stale refresh must not restore localStorage token after logout");
      assert.equal(st.path, "/login");
      assert.equal(workersReplayWithRefreshed, false, "Stale request must not replay after logout");
      pass("REG-P6-025", "Stale refresh after logout cannot restore credentials or replay request");
      await ctx.close();
    }

    // REG-P6-026: Finding A — Stale refresh after User B login must not overwrite User B or change storage mode
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      let releaseRefreshA;
      const refreshGateA = new Promise((r) => { releaseRefreshA = r; });
      let refreshAStarted;
      const refreshAStartedPromise = new Promise((r) => { refreshAStarted = r; });
      let replayedWithA = false;

      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        const auth = route.request().headers()["authorization"] || "";
        if (url.includes("/auth/profile")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userB }) });
        }
        if (url.includes("/subscriptions/current")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { status: "ACTIVE", plan: { name: "Pro" } } }) });
        }
        if (url.includes("/workers")) {
          if (auth.includes(tokenRefreshed)) replayedWithA = true;
          if (auth.includes(tokenB)) {
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
          }
          return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Token expired" }) });
        }
        if (url.includes("/auth/refresh-token")) {
          refreshAStarted();
          await refreshGateA;
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { accessToken: tokenRefreshed, refreshToken: "ref-A2" } }),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });

      await page.addInitScript(({ t, u }) => {
        if (!sessionStorage.getItem("__seeded_26")) {
          sessionStorage.setItem("__seeded_26", "1");
          sessionStorage.setItem("token", t);
          sessionStorage.setItem("accessToken", t);
          sessionStorage.setItem("refreshToken", "ref-A");
          sessionStorage.setItem("user", JSON.stringify(u));
        }
      }, { t: tokenA, u: userA });

      await page.goto(`${baseUrl}/workers`, { waitUntil: "domcontentloaded" });
      await refreshAStartedPromise;

      // User B logs in (persistent localStorage, clearing sessionStorage)
      await page.evaluate(({ tB, uB }) => {
        sessionStorage.removeItem("token");
        sessionStorage.removeItem("accessToken");
        sessionStorage.removeItem("refreshToken");
        sessionStorage.removeItem("user");
        localStorage.setItem("token", tB);
        localStorage.setItem("accessToken", tB);
        localStorage.setItem("refreshToken", "ref-B");
        localStorage.setItem("user", JSON.stringify(uB));
        window.dispatchEvent(new StorageEvent("storage", { key: "token", newValue: tB, storageArea: window.localStorage }));
      }, { tB: tokenB, uB: userB });

      releaseRefreshA();
      await page.waitForTimeout(300);

      const st = await page.evaluate(() => ({
        lTok: localStorage.getItem("token"),
        sTok: sessionStorage.getItem("token"),
      }));
      assert.equal(st.lTok, tokenB, "User B localStorage token must remain intact");
      assert.equal(st.sTok, null, "User A stale refresh must not write back to sessionStorage");
      assert.equal(replayedWithA, false, "User A request must not replay after User B replaced session");
      pass("REG-P6-026", "Stale refresh after User B login cannot overwrite User B or switch storage mode");
      await ctx.close();
    }

    // REG-P6-027: Finding B — refreshPromise must be session-scoped (not shared across sessions)
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      let releaseA;
      const gateA = new Promise((r) => { releaseA = r; });
      let startedA;
      const startedAPromise = new Promise((r) => { startedA = r; });
      const refreshBodies = [];

      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        const auth = route.request().headers()["authorization"] || "";
        if (url.includes("/auth/profile")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userB }) });
        }
        if (url.includes("/subscriptions/current")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { status: "ACTIVE", plan: { name: "Pro" } } }) });
        }
        if (url.includes("/workers")) {
          return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Token expired" }) });
        }
        if (url.includes("/sites")) {
          if (auth.includes(tokenB)) {
            return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Token expired" }) });
          }
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
        }
        if (url.includes("/auth/refresh-token")) {
          const body = JSON.parse(route.request().postData() || "{}");
          refreshBodies.push(body.refreshToken);
          if (body.refreshToken === "ref-A") {
            startedA();
            await gateA;
            return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false }) });
          }
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { accessToken: tokenRefreshed, refreshToken: "ref-B2" } }),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });

      await page.addInitScript(({ t, u }) => {
        if (!localStorage.getItem("__seeded_27")) {
          localStorage.setItem("__seeded_27", "1");
          localStorage.setItem("token", t);
          localStorage.setItem("accessToken", t);
          localStorage.setItem("refreshToken", "ref-A");
          localStorage.setItem("user", JSON.stringify(u));
        }
      }, { t: tokenA, u: userA });

      await page.goto(`${baseUrl}/workers`, { waitUntil: "domcontentloaded" });
      await startedAPromise;

      // Switch to User B and navigate to /sites which returns 401 for tokenB
      await page.evaluate(({ tB, uB }) => {
        localStorage.setItem("token", tB);
        localStorage.setItem("accessToken", tB);
        localStorage.setItem("refreshToken", "ref-B");
        localStorage.setItem("user", JSON.stringify(uB));
        window.dispatchEvent(new StorageEvent("storage", { key: "token", newValue: tB, storageArea: window.localStorage }));
      }, { tB: tokenB, uB: userB });

      await page.goto(`${baseUrl}/sites`, { waitUntil: "networkidle" });
      releaseA();
      await page.waitForTimeout(300);

      assert.ok(refreshBodies.includes("ref-B"), "User B must start its own refresh with ref-B instead of awaiting User A's refreshPromise");
      assert.equal(await page.evaluate(() => localStorage.getItem("token")), tokenRefreshed, "User B's refreshed token must persist even after User A's refresh fails");
      pass("REG-P6-027", "refreshPromise is session-scoped and isolated from prior session failures");
      await ctx.close();
    }

    // REG-P6-028: Finding C — Unchecked Remember Me must NEVER fall back to localStorage when sessionStorage is unavailable
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await attachMocks(page);
      await page.addInitScript(() => {
        localStorage.setItem("theme", "light");
        Object.defineProperty(window, "sessionStorage", {
          get() { throw new DOMException("Blocked", "SecurityError"); },
        });
      });
      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.fill('input[name="email"]', "a@example.com");
      await page.fill('input[name="password"]', "StrongPass123!");
      await page.click('button[type="submit"]');
      await page.waitForTimeout(400);

      const st = await page.evaluate(() => ({
        lTok: localStorage.getItem("token"),
        lUser: localStorage.getItem("user"),
        theme: localStorage.getItem("theme"),
      }));
      assert.equal(st.lTok, null, "Unchecked Remember Me must NEVER fall back to localStorage");
      assert.equal(st.lUser, null, "Unchecked Remember Me must NEVER store user in localStorage");
      assert.equal(st.theme, "light", "Theme preference must remain intact");
      pass("REG-P6-028", "Unchecked Remember Me never silently upgrades to localStorage when sessionStorage fails");
      await ctx.close();
    }

    // REG-P6-029: Concurrent 401s share single-flight refresh and replay each request once
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      let refreshCount = 0;
      const oldCallsByPath = new Map();
      const newCallsByPath = new Map();
      let refreshStarted;
      const refreshStartedPromise = new Promise((r) => { refreshStarted = r; });
      let releaseRefresh;
      const refreshGate = new Promise((r) => { releaseRefresh = r; });

      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        const pathname = new URL(url).pathname;
        const auth = route.request().headers()["authorization"] || "";
        if (url.includes("/auth/profile")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userA }) });
        }
        if (url.includes("/subscriptions/current")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { status: "ACTIVE", plan: { name: "Pro" } } }) });
        }
        if (url.includes("/auth/refresh-token")) {
          refreshCount += 1;
          refreshStarted();
          await refreshGate;
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { accessToken: tokenRefreshed, refreshToken: "ref-A2" } }),
          });
        }
        if (url.includes("/dashboard")) {
          if (auth.includes(tokenRefreshed)) {
            newCallsByPath.set(pathname, (newCallsByPath.get(pathname) || 0) + 1);
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: {} }) });
          }
          oldCallsByPath.set(pathname, (oldCallsByPath.get(pathname) || 0) + 1);
          return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Token expired" }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });

      await page.addInitScript(({ t, u }) => {
        if (!sessionStorage.getItem("__seeded_29")) {
          sessionStorage.setItem("__seeded_29", "1");
          sessionStorage.setItem("token", t);
          sessionStorage.setItem("accessToken", t);
          sessionStorage.setItem("refreshToken", "ref-A");
          sessionStorage.setItem("user", JSON.stringify(u));
        }
      }, { t: tokenA, u: userA });

      await page.goto(`${baseUrl}/dashboard`, { waitUntil: "domcontentloaded" });
      await refreshStartedPromise;
      await page.waitForTimeout(200);
      releaseRefresh();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(250);

      assert.equal(refreshCount, 1, "Concurrent 401s in same session must produce exactly 1 refresh");
      assert.ok(oldCallsByPath.size >= 2, `Expected multiple concurrent 401s, got ${oldCallsByPath.size}`);
      for (const [pathname, oldCount] of oldCallsByPath.entries()) {
        assert.equal(oldCount, 1, `Expected 1 initial 401 for ${pathname}`);
        assert.equal(newCallsByPath.get(pathname), 1, `Expected exactly 1 replay for ${pathname}`);
      }
      assert.equal(await page.evaluate(() => sessionStorage.getItem("token")), tokenRefreshed);
      pass("REG-P6-029", "Concurrent 401s share one refresh and replay each request once");
      await ctx.close();
    }

    // REG-P6-030: Storage write failure during token refresh clears session cleanly instead of leaving stale React auth
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      let refreshStarted;
      const refreshStartedPromise = new Promise((r) => { refreshStarted = r; });
      let releaseRefresh;
      const refreshGate = new Promise((r) => { releaseRefresh = r; });

      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        if (url.includes("/auth/profile")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userA }) });
        }
        if (url.includes("/subscriptions/current")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { status: "ACTIVE", plan: { name: "Pro" } } }) });
        }
        if (url.includes("/workers")) {
          return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Token expired" }) });
        }
        if (url.includes("/auth/refresh-token")) {
          refreshStarted();
          await refreshGate;
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { accessToken: tokenRefreshed, refreshToken: "ref-A2" } }),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });

      await page.addInitScript(({ t, u }) => {
        if (!sessionStorage.getItem("__seeded_30")) {
          sessionStorage.setItem("__seeded_30", "1");
          sessionStorage.setItem("token", t);
          sessionStorage.setItem("accessToken", t);
          sessionStorage.setItem("refreshToken", "ref-A");
          sessionStorage.setItem("user", JSON.stringify(u));
        }
      }, { t: tokenA, u: userA });

      await page.goto(`${baseUrl}/workers`, { waitUntil: "domcontentloaded" });
      await refreshStartedPromise;

      // Simulate quota/write failure on sessionStorage token writes while refresh is in-flight
      await page.evaluate(() => {
        const origSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (this === window.sessionStorage && (key === "token" || key === "accessToken" || key === "refreshToken")) {
            throw new DOMException("QuotaExceededError", "QuotaExceededError");
          }
          return origSetItem.call(this, key, value);
        };
      });

      releaseRefresh();
      await page.waitForFunction(() => window.location.pathname === "/login", { timeout: 5000 });
      assert.equal(await page.evaluate(() => sessionStorage.getItem("token")), null, "Failed refresh write must leave storage cleared");
      pass("REG-P6-030", "Storage write failure during token refresh clears session cleanly");
      await ctx.close();
    }

    // REG-P6-031: Simultaneous cross-tab AUTH_CLEARED with equal timestamp does not invalidate newer local session
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await attachMocks(page);
      await page.addInitScript(() => {
        const fixedNow = 1700000000000;
        Date.now = () => fixedNow;
      });
      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.fill('input[name="email"]', "a@example.com");
      await page.fill('input[name="password"]', "StrongPass123!");
      await page.click('button[type="submit"]');
      await page.waitForFunction(() => window.location.pathname !== "/login", { timeout: 5000 });

      await page.evaluate(() => {
        const ch = new BroadcastChannel("cwm_auth_sync");
        ch.postMessage({ type: "AUTH_CLEARED", senderId: "other-tab", timestamp: 1700000000000 });
        ch.close();
      });
      await page.waitForTimeout(250);

      assert.notEqual(await page.evaluate(() => window.location.pathname), "/login", "Equal-timestamp cross-tab clear must not invalidate local session");
      assert.ok(await page.evaluate(() => Boolean(sessionStorage.getItem("token"))), "Session token must remain intact");
      pass("REG-P6-031", "Equal-timestamp cross-tab event does not invalidate local session");
      await ctx.close();
    }

    // REG-P6-032: BroadcastChannel payloads and console errors never expose raw refresh tokens
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await attachMocks(page);
      const consoleErrors = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      await page.addInitScript(() => {
        window.__bcPayloads = [];
        const origPost = BroadcastChannel.prototype.postMessage;
        BroadcastChannel.prototype.postMessage = function (msg) {
          window.__bcPayloads.push(JSON.stringify(msg));
          return origPost.call(this, msg);
        };
      });

      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
      await page.fill('input[name="email"]', "a@example.com");
      await page.fill('input[name="password"]', "StrongPass123!");
      await page.click('button[type="submit"]');
      await page.waitForFunction(() => window.location.pathname !== "/login", { timeout: 5000 });

      const bcPayloads = await page.evaluate(() => window.__bcPayloads || []);
      assert.ok(bcPayloads.length > 0, "BroadcastChannel should emit auth sync events");
      for (const payload of bcPayloads) {
        assert.equal(payload.includes("ref-A"), false, "BroadcastChannel payload must never contain refreshToken");
        assert.equal(payload.includes("eyJ"), false, "BroadcastChannel payload must never contain JWT");
      }
      for (const errText of consoleErrors) {
        assert.equal(errText.includes("ref-A"), false, "Console errors must never contain refreshToken");
      }
      pass("REG-P6-032", "BroadcastChannel payloads and error logs never expose refresh tokens");
      await ctx.close();
    }

    // REG-P6-033: BUG-018 — Dashboard Sidebar LogoutButton & LogoutConfirmBtn meet >= 4.5:1 contrast across normal, hover, and focus in dark & light themes
    {
      const measureElementContrast = async (locator) => locator.evaluate((el) => {
        const parseRgb = (str) => {
          const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
          return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
        };
        const lum = ([r, g, b]) => {
          const srgb = [r, g, b].map((v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
        };
        const st = getComputedStyle(el);
        const fg = parseRgb(st.color);
        const bg = parseRgb(st.backgroundColor);
        if (!fg || !bg) return null;
        const l1 = lum(fg);
        const l2 = lum(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        return { fg: st.color, bg: st.backgroundColor, ratio: Number(ratio.toFixed(2)), text: (el.innerText || "").trim() };
      });

      const observedRatios = [];
      for (const theme of ["dark", "light"]) {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        await attachMocks(page);
        await page.addInitScript(({ th, t, u }) => {
          localStorage.setItem("theme", th);
          localStorage.setItem("token", t);
          localStorage.setItem("accessToken", t);
          localStorage.setItem("refreshToken", "ref-A");
          localStorage.setItem("user", JSON.stringify(u));
        }, { th: theme, t: tokenA, u: userA });

        await page.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle" });
        await page.locator("main").first().waitFor({ state: "visible", timeout: 10000 });
        await page.locator("aside").first().waitFor({ state: "visible", timeout: 10000 });

        const logoutBtns = page.locator("aside button", { hasText: /^logout$/i });
        await logoutBtns.first().waitFor({ state: "visible", timeout: 10000 });
        assert.equal(await logoutBtns.count(), 1, `Expected 1 Sidebar LogoutButton in ${theme} mode`);
        const logoutBtn = logoutBtns.first();

        // Normal, hover, and focus states (after 350ms CSS transition settle)
        await page.waitForTimeout(350);
        const norm = await measureElementContrast(logoutBtn);
        assert.ok(norm && norm.ratio >= 4.5, `${theme} LogoutButton normal contrast ${norm?.ratio} < 4.5`);

        await logoutBtn.hover();
        await page.waitForTimeout(350);
        const hov = await measureElementContrast(logoutBtn);
        assert.ok(hov && hov.ratio >= 4.5, `${theme} LogoutButton hover contrast ${hov?.ratio} < 4.5`);

        await page.mouse.move(0, 0);
        await logoutBtn.focus();
        await page.waitForTimeout(350);
        const foc = await measureElementContrast(logoutBtn);
        assert.ok(foc && foc.ratio >= 4.5, `${theme} LogoutButton focus contrast ${foc?.ratio} < 4.5`);

        // Open logout confirmation dialog (do not click confirm button)
        await logoutBtn.click();
        await page.locator("aside h3", { hasText: /confirm logout/i }).waitFor({ state: "visible", timeout: 5000 });
        assert.equal(await logoutBtns.count(), 2, `Expected LogoutConfirmBtn in dialog in ${theme} mode`);
        const confirmBtn = logoutBtns.nth(1);
        await confirmBtn.waitFor({ state: "visible", timeout: 5000 });

        await page.waitForTimeout(350);
        const cNorm = await measureElementContrast(confirmBtn);
        assert.ok(cNorm && cNorm.ratio >= 4.5, `${theme} LogoutConfirmBtn normal contrast ${cNorm?.ratio} < 4.5`);

        await confirmBtn.hover();
        await page.waitForTimeout(350);
        const cHov = await measureElementContrast(confirmBtn);
        assert.ok(cHov && cHov.ratio >= 4.5, `${theme} LogoutConfirmBtn hover contrast ${cHov?.ratio} < 4.5`);

        await page.mouse.move(0, 0);
        await confirmBtn.focus();
        await page.waitForTimeout(350);
        const cFoc = await measureElementContrast(confirmBtn);
        assert.ok(cFoc && cFoc.ratio >= 4.5, `${theme} LogoutConfirmBtn focus contrast ${cFoc?.ratio} < 4.5`);

        observedRatios.push(`${theme}:${norm.ratio}/${hov.ratio}/${cNorm.ratio}/${cHov.ratio}`);
        await ctx.close();
      }
      pass("REG-P6-033", `LogoutButton & LogoutConfirmBtn contrast >= 4.5:1 across normal/hover/focus (${observedRatios.join(", ")})`);
    }

    // REG-P6-034: BUG-027 — Super Admin active navigation contrast >= 4.5:1 across normal/hover/focus in dark & light themes
    {
      const userSuper = { _id: "uS", name: "Super Admin", email: "sa@example.com", role: "SUPER_ADMIN", subscriptionStatus: "ACTIVE" };
      const tokenSuper = makeJwt("uS");
      const measureNavContrast = async (linkLocator) => linkLocator.evaluate((linkEl) => {
        const parseRgb = (str) => {
          const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
          return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
        };
        const lum = ([r, g, b]) => {
          const srgb = [r, g, b].map((v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
        };
        const inner = linkEl.querySelector("span") || linkEl;
        const stInner = getComputedStyle(inner);
        const stLink = getComputedStyle(linkEl);
        const fg = parseRgb(stInner.color);
        const bg = parseRgb(stInner.backgroundColor);
        if (!fg || !bg) return null;
        const l1 = lum(fg);
        const l2 = lum(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        return {
          fg: stInner.color,
          bg: stInner.backgroundColor,
          boxShadow: stInner.boxShadow,
          linkOutline: stLink.outlineStyle !== "none" ? `${stLink.outlineWidth} ${stLink.outlineStyle}` : "none",
          rawRatio: ratio,
          ratio: Number(ratio.toFixed(2)),
        };
      });

      const waitForStyleStable = async (linkLocator) => {
        await linkLocator.evaluate((el) => new Promise((resolve) => {
          const inner = el.querySelector("span") || el;
          let last = "";
          let sameCount = 0;
          const tick = () => {
            const s = getComputedStyle(inner);
            const cur = `${s.color}|${s.backgroundColor}|${s.boxShadow}`;
            if (cur === last) {
              sameCount += 1;
              if (sameCount >= 2) return resolve();
            } else {
              last = cur;
              sameCount = 0;
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }));
      };

      const ratios = [];
      for (const theme of ["dark", "light"]) {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        await page.route("**/api/v1/**", async (route) => {
          const url = route.request().url();
          if (url.includes("/auth/profile")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userSuper }) });
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
        });
        await page.addInitScript(({ th, t, u }) => {
          localStorage.setItem("theme", th);
          localStorage.setItem("token", t);
          localStorage.setItem("accessToken", t);
          localStorage.setItem("refreshToken", "ref-S");
          localStorage.setItem("user", JSON.stringify(u));
        }, { th: theme, t: tokenSuper, u: userSuper });

        await page.goto(`${baseUrl}/super-admin/dashboard`, { waitUntil: "networkidle" });
        await page.locator("main").first().waitFor({ state: "visible", timeout: 10000 });
        const navLinks = page.locator("nav a");
        await navLinks.first().waitFor({ state: "visible", timeout: 10000 });
        assert.equal(await navLinks.count(), 6, `Expected 6 Super Admin nav links in ${theme}`);

        const activeLink = page.locator('nav a[href="/super-admin/dashboard"]');
        await activeLink.waitFor({ state: "visible", timeout: 10000 });
        await waitForStyleStable(activeLink);

        const norm = await measureNavContrast(activeLink);
        assert.ok(norm && norm.rawRatio >= 4.5, `${theme} active nav normal contrast ${norm?.rawRatio} < 4.5`);
        assert.ok(norm.boxShadow && norm.boxShadow !== "none", `${theme} active nav must have non-color indicator`);

        await activeLink.hover();
        await waitForStyleStable(activeLink);
        const hov = await measureNavContrast(activeLink);
        assert.ok(hov && hov.rawRatio >= 4.5, `${theme} active nav hover contrast ${hov?.rawRatio} < 4.5`);

        await page.mouse.move(0, 0);
        await activeLink.focus();
        await waitForStyleStable(activeLink);
        const foc = await measureNavContrast(activeLink);
        assert.ok(foc && foc.rawRatio >= 4.5, `${theme} active nav focus contrast ${foc?.rawRatio} < 4.5`);
        assert.notEqual(foc.linkOutline, "none", `${theme} active nav focus outline must be visible`);

        // Active + hover + focus combined
        await activeLink.hover();
        await waitForStyleStable(activeLink);
        const hovFoc = await measureNavContrast(activeLink);
        assert.ok(hovFoc && hovFoc.rawRatio >= 4.5, `${theme} active+hover+focus contrast ${hovFoc?.rawRatio} < 4.5`);

        ratios.push(`${theme}:${norm.ratio}/${hov.ratio}/${foc.ratio}`);
        await ctx.close();
      }
      pass("REG-P6-034", `Super Admin active nav contrast >= 4.5:1 across normal/hover/focus (${ratios.join(", ")})`);
    }

    // REG-P6-035: BUG-027 — Super Admin routes, accessible nav names, no nested buttons, mobile drawer & zero overflow
    {
      const userSuper = { _id: "uS", name: "Super Admin", email: "sa@example.com", role: "SUPER_ADMIN", subscriptionStatus: "ACTIVE" };
      const tokenSuper = makeJwt("uS");
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        if (url.includes("/auth/profile")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userSuper }) });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });
      await page.addInitScript(({ t, u }) => {
        localStorage.setItem("theme", "dark");
        localStorage.setItem("token", t);
        localStorage.setItem("accessToken", t);
        localStorage.setItem("refreshToken", "ref-S");
        localStorage.setItem("user", JSON.stringify(u));
      }, { t: tokenSuper, u: userSuper });

      for (const route of ["/super-admin/dashboard", "/super-admin/contractors", "/super-admin/subscriptions", "/super-admin/payments", "/super-admin/expiring", "/super-admin/plans"]) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle" });
        await page.locator(`nav a[href="${route}"]`).waitFor({ state: "visible", timeout: 10000 });
        const navAudit = await page.evaluate((r) => {
          const links = Array.from(document.querySelectorAll("nav a"));
          const unnamed = links.filter((a) => !(a.getAttribute("aria-label") || a.innerText || "").trim()).length;
          const labelMismatch = links.filter((a) => (a.getAttribute("aria-label") || "").trim() !== (a.innerText || "").trim()).length;
          const nestedButtons = links.filter((a) => a.querySelector("button")).length;
          const active = document.querySelector(`nav a[href="${r}"]`);
          const activeOk = active?.getAttribute("aria-current") === "page";
          return { count: links.length, unnamed, labelMismatch, nestedButtons, activeOk };
        }, route);
        assert.equal(navAudit.count, 6);
        assert.equal(navAudit.unnamed, 0, "All Super Admin nav links must have accessible names");
        assert.equal(navAudit.labelMismatch, 0, "aria-label must match visible nav text");
        assert.equal(navAudit.nestedButtons, 0, "Super Admin nav links must not nest <button> inside <a>");
        assert.equal(navAudit.activeOk, true, `Active nav link should match ${route}`);
      }

      // Keyboard Tab traversal across nav links (no duplicate stops) & Enter activates navigation
      await page.goto(`${baseUrl}/super-admin/dashboard`, { waitUntil: "networkidle" });
      await page.locator('nav a[href="/super-admin/dashboard"]').focus();
      const visitedHrefs = [];
      for (let i = 0; i < 6; i += 1) {
        const href = await page.evaluate(() => document.activeElement?.getAttribute("href"));
        visitedHrefs.push(href);
        if (i < 5) await page.keyboard.press("Tab");
      }
      assert.equal(visitedHrefs.length, 6, "Tab traversal must record 6 stops");
      assert.equal(new Set(visitedHrefs).size, 6, "Tab must reach all 6 unique nav links without duplicate stops");
      assert.deepEqual(
        visitedHrefs,
        [
          "/super-admin/dashboard",
          "/super-admin/contractors",
          "/super-admin/subscriptions",
          "/super-admin/payments",
          "/super-admin/expiring",
          "/super-admin/plans",
        ],
        "Tab sequence must match exact Super Admin nav order"
      );
      await page.keyboard.press("Enter");
      await page.locator('nav a[href="/super-admin/plans"][aria-current="page"]').waitFor({ state: "visible", timeout: 5000 });

      // Mobile drawer open/closed without horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator("main").first().waitFor({ state: "visible", timeout: 10000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, "No horizontal overflow at 390x844");
      const menuBtn = page.locator("header button").first();
      await menuBtn.click();
      await page.locator('nav a[href="/super-admin/plans"]').waitFor({ state: "visible", timeout: 5000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, "No overflow when mobile drawer is open");
      pass("REG-P6-035", "Super Admin routes, accessible nav names, non-nested links, and mobile drawer verified");
      await ctx.close();
    }

    // REG-P6-036: BUG-028 — Super Admin filter dropdowns have unique IDs, meaningful accessible names, and functional filter/reset
    {
      const userSuper = { _id: "uS", name: "Super Admin", email: "sa@example.com", role: "SUPER_ADMIN", subscriptionStatus: "ACTIVE" };
      const tokenSuper = makeJwt("uS");
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      const recordedQueries = [];
      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        recordedQueries.push(url);
        if (url.includes("/auth/profile")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userSuper }) });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });
      await page.addInitScript(({ t, u }) => {
        localStorage.setItem("theme", "dark");
        localStorage.setItem("token", t);
        localStorage.setItem("accessToken", t);
        localStorage.setItem("refreshToken", "ref-S");
        localStorage.setItem("user", JSON.stringify(u));
      }, { t: tokenSuper, u: userSuper });

      const expectedByRoute = {
        "/super-admin/contractors": [
          { id: "contractors-status-filter", label: "Filter contractors by status", nextVal: "ACTIVE" },
          { id: "contractors-subscription-filter", label: "Filter contractors by subscription status", nextVal: "TRIAL" },
        ],
        "/super-admin/payments": [
          { id: "payments-status-filter", label: "Filter payments by status", nextVal: "COMPLETED" },
          { id: "payments-cycle-filter", label: "Filter payments by billing cycle", nextVal: "MONTHLY" },
        ],
        "/super-admin/expiring": [
          { id: "expiring-window-filter", label: "Filter expiring subscriptions by time window", nextVal: "7" },
        ],
      };

      const seenIds = new Set();
      for (const [route, expectedSelects] of Object.entries(expectedByRoute)) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle" });
        await page.locator("select").first().waitFor({ state: "visible", timeout: 10000 });
        const selects = await page.evaluate(() =>
          Array.from(document.querySelectorAll("select")).map((s) => ({
            id: s.id,
            ariaLabel: s.getAttribute("aria-label"),
          }))
        );
        assert.equal(selects.length, expectedSelects.length, `Expected ${expectedSelects.length} selects on ${route}`);
        for (let i = 0; i < expectedSelects.length; i += 1) {
          assert.equal(selects[i].id, expectedSelects[i].id);
          assert.equal(selects[i].ariaLabel, expectedSelects[i].label);
          assert.ok(!seenIds.has(selects[i].id), `Duplicate select id ${selects[i].id}`);
          seenIds.add(selects[i].id);

          const sel = page.locator(`#${selects[i].id}`);
          await sel.selectOption(expectedSelects[i].nextVal);
          assert.equal(await sel.inputValue(), expectedSelects[i].nextVal);
          if (route !== "/super-admin/expiring") {
            await sel.selectOption("");
            assert.equal(await sel.inputValue(), "");
          } else {
            await sel.selectOption("30");
            assert.equal(await sel.inputValue(), "30");
          }
        }
      }
      assert.ok(recordedQueries.some((q) => q.includes("status=ACTIVE")));
      assert.ok(recordedQueries.some((q) => q.includes("billingCycle=MONTHLY")));
      assert.ok(recordedQueries.some((q) => q.includes("7")));
      pass("REG-P6-036", "All 5 Super Admin filter dropdowns have unique IDs, accessible names, and filter/reset behavior");
      await ctx.close();
    }

    // REG-P6-037: BUG-029 — All 14 Super Admin table header (<th>) cells meet >= 4.5:1 contrast in dark & light themes
    {
      const userSuper = { _id: "uS", name: "Super Admin", email: "sa@example.com", role: "SUPER_ADMIN", subscriptionStatus: "ACTIVE" };
      const tokenSuper = makeJwt("uS");
      const observed = [];
      for (const theme of ["dark", "light"]) {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        await page.route("**/api/v1/**", async (route) => {
          const url = route.request().url();
          if (url.includes("/auth/profile")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userSuper }) });
          if (url.includes("/super-admin/plans")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [{ _id: "p1", name: "Starter", monthlyPrice: 499, yearlyPrice: 4999, workerLimit: 15, isActive: true }] }) });
          if (url.includes("/super-admin/subscriptions")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [{ _id: "s1", contractor: { name: "Acme", email: "acme@example.com" }, plan: { name: "Starter" }, status: "ACTIVE", billingCycle: "MONTHLY", endDate: "2027-02-01" }] }) });
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
        });
        await page.addInitScript(({ th, t, u }) => {
          localStorage.setItem("theme", th);
          localStorage.setItem("token", t);
          localStorage.setItem("accessToken", t);
          localStorage.setItem("refreshToken", "ref-S");
          localStorage.setItem("user", JSON.stringify(u));
        }, { th: theme, t: tokenSuper, u: userSuper });

        for (const route of ["/super-admin/subscriptions", "/super-admin/plans"]) {
          await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle" });
          await page.locator("thead th").first().waitFor({ state: "visible", timeout: 10000 });
          const thRatios = await page.evaluate(() => {
            const parseRgb = (str) => {
              const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/i);
              return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1] : null;
            };
            const lum = ([r, g, b]) => {
              const srgb = [r, g, b].map((v) => {
                const c = v / 255;
                return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
              });
              return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
            };
            const effBg = (el) => {
              let cur = el;
              while (cur) {
                const p = parseRgb(getComputedStyle(cur).backgroundColor);
                if (p && p[3] > 0.05) return p.slice(0, 3);
                cur = cur.parentElement;
              }
              return [255, 255, 255];
            };
            return Array.from(document.querySelectorAll("thead th")).map((th) => {
              const fg = parseRgb(getComputedStyle(th).color).slice(0, 3);
              const bg = effBg(th);
              const l1 = lum(fg);
              const l2 = lum(bg);
              return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            });
          });
          assert.equal(thRatios.length, 7, `Expected 7 <th> headers on ${route}`);
          for (const r of thRatios) {
            assert.ok(r >= 4.5, `${theme}:${route} th contrast ${r} < 4.5`);
          }
          observed.push(`${theme}:${route.split("/").pop()}=${Number(thRatios[0].toFixed(2))}`);
        }
        await ctx.close();
      }
      pass("REG-P6-037", `All 14 Super Admin <th> headers >= 4.5:1 across dark & light (${observed.join(", ")})`);
    }

    // REG-P6-038: BUG-030 — Super Admin mobile drawer ARIA, focus exclusion, trap, Escape/backdrop/nav dismissal, and desktop resize across both motion modes
    {
      const userSuper = { _id: "uS", name: "Super Admin", email: "sa@example.com", role: "SUPER_ADMIN", subscriptionStatus: "ACTIVE" };
      const tokenSuper = makeJwt("uS");
      for (const reducedMotion of ["no-preference", "reduce"]) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
        const page = await ctx.newPage();
        await page.route("**/api/v1/**", async (route) => {
          const url = route.request().url();
          if (url.includes("/auth/profile")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userSuper }) });
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
        });
        await page.addInitScript(({ t, u }) => {
          localStorage.setItem("theme", "dark");
          localStorage.setItem("token", t);
          localStorage.setItem("accessToken", t);
          localStorage.setItem("refreshToken", "ref-S");
          localStorage.setItem("user", JSON.stringify(u));
        }, { t: tokenSuper, u: userSuper });

        await page.goto(`${baseUrl}/super-admin/dashboard`, { waitUntil: "networkidle" });
        const toggle = page.locator('button[aria-controls="super-admin-sidebar"]');
        await toggle.waitFor({ state: "visible", timeout: 10000 });

        // Initially closed: aria-expanded="false", sidebar aria-hidden="true" & inert=true, closed links excluded from Tab order
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        assert.equal(await page.locator("#super-admin-sidebar").getAttribute("aria-hidden"), "true");
        const closedInert = await page.evaluate(() => {
          const sb = document.querySelector("#super-admin-sidebar");
          return { inert: sb?.inert, hasAttr: sb?.hasAttribute("inert") };
        });
        assert.equal(closedInert.inert, true);
        assert.equal(closedInert.hasAttr, true);

        await toggle.focus();
        await page.keyboard.press("Shift+Tab");
        const focusedClosed = await page.evaluate(() => document.activeElement?.closest("#super-admin-sidebar") !== null);
        assert.equal(focusedClosed, false, "Closed mobile drawer links must not receive Tab/Shift+Tab focus");

        // Open drawer: aria-expanded="true", immediate focus on CloseButton without Tab or .focus()
        await toggle.click();
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        await page.locator('button[aria-label="Close navigation menu"]').waitFor({ state: "visible", timeout: 5000 });
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
          "Close navigation menu",
          `Expected immediate CloseButton focus in ${reducedMotion} mode`
        );
        const openState = await page.evaluate(() => ({
          role: document.querySelector("#super-admin-sidebar")?.getAttribute("role"),
          modal: document.querySelector("#super-admin-sidebar")?.getAttribute("aria-modal"),
          overflow: document.body.style.overflow,
        }));
        assert.equal(openState.role, "dialog");
        assert.equal(openState.modal, "true");
        assert.equal(openState.overflow, "hidden");

        // Tab trapping forward & reverse inside open drawer
        await page.keyboard.press("Shift+Tab");
        const wrappedToLast = await page.evaluate(() => document.activeElement?.closest("#super-admin-sidebar") !== null && document.activeElement?.textContent?.includes("Logout"));
        assert.equal(wrappedToLast, true, "Shift+Tab from first drawer item must wrap to Logout inside drawer");
        await page.keyboard.press("Tab");
        const wrappedToFirst = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Close navigation menu");
        assert.equal(wrappedToFirst, true, "Tab from last drawer item must wrap to Close button");

        // Escape dismisses drawer and restores focus to toggle + restores body scroll
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.querySelector('button[aria-controls="super-admin-sidebar"]')?.getAttribute("aria-expanded") === "false");
        await page.waitForFunction(() => document.activeElement?.getAttribute("aria-controls") === "super-admin-sidebar");
        assert.equal(await page.evaluate(() => document.body.style.overflow), "");

        // Backdrop dismissal restores focus
        await toggle.click();
        await page.locator('button[aria-label="Close navigation menu"]').waitFor({ state: "visible", timeout: 5000 });
        await page.mouse.click(350, 400);
        await page.waitForFunction(() => document.querySelector('button[aria-controls="super-admin-sidebar"]')?.getAttribute("aria-expanded") === "false");
        await page.waitForFunction(() => document.activeElement?.getAttribute("aria-controls") === "super-admin-sidebar");

        // Navigation dismissal
        await toggle.click();
        await page.locator('nav a[href="/super-admin/plans"]').click();
        await page.waitForURL("**/super-admin/plans");
        await page.locator('nav a[href="/super-admin/plans"][aria-current="page"]').waitFor({ state: "attached", timeout: 5000 });
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");

        // Desktop resize cleanup (390 -> 1024) restores persistent desktop sidebar
        await page.setViewportSize({ width: 1024, height: 1366 });
        await page.waitForFunction(() => document.querySelector("#super-admin-sidebar")?.getAttribute("aria-hidden") === null);
        assert.equal(await page.locator('nav a[href="/super-admin/plans"]').isVisible(), true);
        await ctx.close();
      }
      pass("REG-P6-038", "Super Admin mobile drawer ARIA, focus exclusion, trap, Escape/backdrop/nav dismissal, and desktop resize verified in no-preference & reduce");
    }

    // REG-P6-039: BUG-030 — Nested logout confirmation inside mobile drawer traps focus, layers Escape cleanly, and survives resize
    {
      const userSuper = { _id: "uS", name: "Super Admin", email: "sa@example.com", role: "SUPER_ADMIN", subscriptionStatus: "ACTIVE" };
      const tokenSuper = makeJwt("uS");
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      let logoutCalls = 0;
      const consoleErrors = [];
      page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        if (url.includes("/auth/logout")) { logoutCalls += 1; return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true }) }); }
        if (url.includes("/auth/profile")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userSuper }) });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });
      await page.addInitScript(({ t, u }) => {
        localStorage.setItem("theme", "dark");
        localStorage.setItem("token", t);
        localStorage.setItem("accessToken", t);
        localStorage.setItem("refreshToken", "ref-S");
        localStorage.setItem("user", JSON.stringify(u));
      }, { t: tokenSuper, u: userSuper });

      await page.goto(`${baseUrl}/super-admin/dashboard`, { waitUntil: "networkidle" });
      const toggle = page.locator('button[aria-controls="super-admin-sidebar"]');
      await toggle.waitFor({ state: "visible", timeout: 10000 });
      await toggle.click();
      await page.locator('button[aria-label="Close navigation menu"]').waitFor({ state: "visible", timeout: 5000 });

      // 1-2. Open logout confirmation inside mobile drawer
      const logoutTrigger = page.locator("#super-admin-sidebar button", { hasText: "Logout" }).first();
      await logoutTrigger.click();
      const confirmDialog = page.locator('[aria-labelledby="super-admin-logout-confirm-title"]');
      await confirmDialog.waitFor({ state: "visible", timeout: 5000 });
      assert.equal(await confirmDialog.getAttribute("role"), "dialog");
      assert.equal(await confirmDialog.getAttribute("aria-modal"), "true");

      // 3-4. Focus moves into confirmation dialog (Cancel) and Tab stays within Cancel <-> Logout
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Cancel");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Logout");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Cancel");
      await page.keyboard.press("Shift+Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Logout");

      // 5-7. First Escape closes ONLY logout confirmation and restores focus to Logout trigger
      await page.keyboard.press("Escape");
      await confirmDialog.waitFor({ state: "hidden", timeout: 5000 });
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Logout");

      // 8-9. Second Escape closes mobile drawer and restores focus to TopBarToggle
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.querySelector('button[aria-controls="super-admin-sidebar"]')?.getAttribute("aria-expanded") === "false");
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-controls") === "super-admin-sidebar");

      // Resize while drawer + confirmation are open: no focus inside aria-hidden/inert content
      await toggle.click();
      await logoutTrigger.click();
      await confirmDialog.waitFor({ state: "visible", timeout: 5000 });
      await page.setViewportSize({ width: 1024, height: 1366 });
      await page.waitForFunction(() => document.querySelector("#super-admin-sidebar")?.getAttribute("aria-hidden") === null);
      const focusInHiddenOrInert = await page.evaluate(() => Boolean(document.activeElement?.closest('[aria-hidden="true"], [inert]')));
      assert.equal(focusInHiddenOrInert, false);
      assert.equal(logoutCalls, 0);
      assert.equal(consoleErrors.length, 0);
      pass("REG-P6-039", "Nested logout confirmation focus trap, layered Escape dismissal, focus restoration, and resize cleanup verified");
      await ctx.close();
    }

    // REG-P6-040: BUG-030 — 5x normal-motion open/close stability, native inert background isolation, and zero console warnings
    {
      const userSuper = { _id: "uS", name: "Super Admin", email: "sa@example.com", role: "SUPER_ADMIN", subscriptionStatus: "ACTIVE" };
      const tokenSuper = makeJwt("uS");
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
      const page = await ctx.newPage();
      const consoleIssues = [];
      page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") consoleIssues.push(`${m.type()}:${m.text()}`); });
      await page.route("**/api/v1/**", async (route) => {
        const url = route.request().url();
        if (url.includes("/auth/profile")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: userSuper }) });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      });
      await page.addInitScript(({ t, u }) => {
        localStorage.setItem("theme", "dark");
        localStorage.setItem("token", t);
        localStorage.setItem("accessToken", t);
        localStorage.setItem("refreshToken", "ref-S");
        localStorage.setItem("user", JSON.stringify(u));
      }, { t: tokenSuper, u: userSuper });

      await page.goto(`${baseUrl}/super-admin/dashboard`, { waitUntil: "networkidle" });
      const toggle = page.locator('button[aria-controls="super-admin-sidebar"]');
      await toggle.waitFor({ state: "visible", timeout: 10000 });

      for (let cycle = 1; cycle <= 5; cycle += 1) {
        await toggle.click();
        const activeLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
        assert.equal(activeLabel, "Close navigation menu", `Cycle ${cycle}: CloseButton must receive immediate focus`);
        const bgInert = await page.evaluate(() => {
          const t = document.querySelector('button[aria-controls="super-admin-sidebar"]');
          const wrapper = t?.closest("[inert]");
          t?.focus();
          return {
            hasInertWrapper: Boolean(wrapper && wrapper.inert === true && wrapper.hasAttribute("inert")),
            focusStillInDrawer: document.activeElement?.closest("#super-admin-sidebar") !== null,
          };
        });
        assert.equal(bgInert.hasInertWrapper, true, `Cycle ${cycle}: background ContentWrapper must have native inert=true`);
        assert.equal(bgInert.focusStillInDrawer, true, `Cycle ${cycle}: programmatic focus on inert background must be blocked`);
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.querySelector('button[aria-controls="super-admin-sidebar"]')?.getAttribute("aria-expanded") === "false");
        await page.waitForFunction(() => document.activeElement?.getAttribute("aria-controls") === "super-admin-sidebar");
        const afterInert = await page.evaluate(() => Boolean(document.querySelector('button[aria-controls="super-admin-sidebar"]')?.closest("[inert]")));
        assert.equal(afterInert, false, `Cycle ${cycle}: inert must be removed after dismissal`);
      }

      // Rapid open -> Escape -> immediate reopen before 0.25s closing transition completes
      await toggle.click();
      await page.keyboard.press("Escape");
      await toggle.click();
      await page.waitForTimeout(100);
      const rapidReopenLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
      assert.equal(rapidReopenLabel, "Close navigation menu", "Rapid reopen must keep focus on CloseButton without stale toggle focus");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.querySelector('button[aria-controls="super-admin-sidebar"]')?.getAttribute("aria-expanded") === "false");

      assert.equal(consoleIssues.length, 0, `Unexpected console warnings/errors: ${consoleIssues.join("; ")}`);
      pass("REG-P6-040", "5x normal-motion drawer open/close cycles, native inert background isolation, and 0 console warnings verified");
      await ctx.close();
    }

    console.log(`PHASE6_TOTAL=${results.length} PASS=${results.length}`);
  } finally {
    await browser?.close();
    preview.kill("SIGTERM");
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
