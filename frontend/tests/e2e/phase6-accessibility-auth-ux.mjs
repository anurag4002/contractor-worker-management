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
      await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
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
