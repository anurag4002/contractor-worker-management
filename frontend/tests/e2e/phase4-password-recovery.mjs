import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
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

const parseRgb = (str) => {
  if (!str) return null;
  const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m) return null;
  return {
    r: Number(m[1]),
    g: Number(m[2]),
    b: Number(m[3]),
    a: m[4] === undefined ? 1 : Number(m[4]),
  };
};

const blendRgb = (fg, bg) => {
  const a = fg.a ?? 1;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
};

const relativeLuminance = ({ r, g, b }) => {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

const contrastRatio = (fgStr, bgStr) => {
  const fg = parseRgb(fgStr);
  const bg = parseRgb(bgStr);
  assert.ok(fg && bg, `Invalid RGB colors: fg=${fgStr}, bg=${bgStr}`);
  const effBg = bg.a < 1 ? blendRgb(bg, { r: 15, g: 23, b: 42, a: 1 }) : bg;
  const effFg = fg.a < 1 ? blendRgb(fg, effBg) : fg;
  const l1 = relativeLuminance(effFg);
  const l2 = relativeLuminance(effBg);
  return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
};

const VIEWPORTS = [
  { name: "320x568", width: 320, height: 568 },
  { name: "360x800", width: 360, height: 800 },
  { name: "375x667", width: 375, height: 667 },
  { name: "390x844", width: 390, height: 844 },
  { name: "412x915", width: 412, height: 915 },
  { name: "430x932", width: 430, height: 932 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "820x1180", width: 820, height: 1180 },
  { name: "1024x1366", width: 1024, height: 1366 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "1440x900", width: 1440, height: 900 },
];

const SYNTHETIC_TOKEN = "11111111-1111-4111-8111-111111111111.syntheticsecret123456";

const openWithTheme = async (browser, theme = "dark", viewport = { width: 390, height: 844 }) => {
  const context = await browser.newContext({ viewport });
  await context.addInitScript((selectedTheme) => {
    localStorage.setItem("theme", selectedTheme);
  }, theme);
  const page = await context.newPage();
  const pageErrors = [];
  const consoleMessages = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "log") {
      consoleMessages.push(msg.text());
    }
  });
  return { context, page, pageErrors, consoleMessages };
};

const fetchAxeSource = async () => {
  const urls = [
    "https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js",
    "https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js",
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.text();
    } catch {
      // Optional online axe-core check
    }
  }
  return null;
};

const run = async () => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const previewProc = spawn(
    "npx",
    ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { cwd: process.cwd(), stdio: "ignore" }
  );

  const artifactsDir = process.env.PHASE4_ARTIFACTS_DIR || "";
  const shotsDir = artifactsDir ? path.join(artifactsDir, "screenshots") : "";
  const resultsDir = artifactsDir ? path.join(artifactsDir, "test-results") : "";
  if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
  if (resultsDir) fs.mkdirSync(resultsDir, { recursive: true });

  const passed = [];
  const metricsReport = {
    contrast: {},
    axe: {},
    responsive: [],
    zoom200: [],
  };

  let browser;
  try {
    await waitForServer(baseUrl);
    const axeSource = await fetchAxeSource();
    browser = await chromium.launch({ headless: true });

    // -------------------------------------------------------------------------
    // REG-P4-001 & REG-P4-002: Forgot Password Dark & Light Styling + Contrast
    // -------------------------------------------------------------------------
    for (const [testId, theme] of [
      ["REG-P4-001", "dark"],
      ["REG-P4-002", "light"],
    ]) {
      const { context, page, pageErrors } = await openWithTheme(browser, theme);
      await page.goto(`${baseUrl}/forgot-password`, { waitUntil: "networkidle" });
      await page.getByRole("heading", { level: 1, name: "Forgot Password" }).waitFor({ state: "visible" });

      const measured = await page.evaluate(() => {
        const main = document.querySelector("main");
        const card = document.querySelector("form")?.parentElement;
        const input = document.getElementById("forgot-email");
        const label = document.querySelector('label[for="forgot-email"]');
        const button = document.querySelector('button[type="submit"]');
        const link = document.querySelector('a[href="/login"]');

        const csCard = getComputedStyle(card);
        const csInput = getComputedStyle(input);
        const csPlaceholder = getComputedStyle(input, "::placeholder");
        const csBtn = getComputedStyle(button);
        const csLink = getComputedStyle(link);

        return {
          hasMain: Boolean(main),
          hasLabel: Boolean(label),
          inputBg: csInput.backgroundColor,
          inputColor: csInput.color,
          inputBorder: csInput.borderColor,
          placeholderColor: csPlaceholder.color,
          cardBg: csCard.backgroundColor,
          buttonBg: csBtn.backgroundColor,
          buttonColor: csBtn.color,
          linkColor: csLink.color,
        };
      });

      assert.equal(measured.hasMain, true);
      assert.equal(measured.hasLabel, true);
      assert.equal(measured.buttonColor, "rgb(255, 255, 255)", `${testId}: Button fg must be #ffffff`);

      if (theme === "dark") {
        assert.equal(measured.inputBg, "rgb(30, 41, 59)", "Dark input bg must match var(--input-bg)");
        assert.equal(measured.inputColor, "rgb(241, 245, 249)", "Dark input fg must match var(--input-text)");
      } else {
        assert.equal(measured.inputBg, "rgb(255, 255, 255)", "Light input bg must match var(--input-bg)");
        assert.equal(measured.inputColor, "rgb(15, 23, 42)", "Light input fg must match var(--input-text)");
      }

      const ratios = {
        buttonText: contrastRatio(measured.buttonColor, measured.buttonBg),
        inputText: contrastRatio(measured.inputColor, measured.inputBg),
        placeholder: contrastRatio(measured.placeholderColor, measured.inputBg),
        inputBorder: contrastRatio(measured.inputBorder, measured.cardBg),
        link: contrastRatio(measured.linkColor, measured.cardBg),
      };

      assert.ok(ratios.buttonText >= 4.5, `${testId}: button contrast ${ratios.buttonText} < 4.5`);
      assert.ok(ratios.inputText >= 4.5, `${testId}: input contrast ${ratios.inputText} < 4.5`);
      assert.ok(ratios.placeholder >= 4.5, `${testId}: placeholder contrast ${ratios.placeholder} < 4.5`);
      assert.ok(ratios.inputBorder >= 3.0, `${testId}: border contrast ${ratios.inputBorder} < 3.0`);
      assert.ok(ratios.link >= 4.5, `${testId}: link contrast ${ratios.link} < 4.5`);

      metricsReport.contrast[`forgot_${theme}`] = { measured, ratios };
      if (shotsDir) {
        await page.screenshot({ path: path.join(shotsDir, `after-forgot-password-${theme}__390x844.png`), fullPage: true });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: path.join(shotsDir, `after-forgot-password-${theme}__1440x900.png`), fullPage: true });
      }

      assert.equal(pageErrors.length, 0);
      passed.push(testId);
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-003: Forgot Password Success Banner Contrast (Dark & Light)
    // -------------------------------------------------------------------------
    {
      for (const theme of ["dark", "light"]) {
        const { context, page, pageErrors } = await openWithTheme(browser, theme);
        await page.route("**/api/v1/auth/forgot-password", (route) =>
          route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              success: true,
              message: "If an account exists with this email, a password reset link has been sent.",
            }),
          })
        );

        await page.goto(`${baseUrl}/forgot-password`, { waitUntil: "networkidle" });
        await page.fill("#forgot-email", "contractor@example.com");
        await page.click('button[type="submit"]');
        const statusBanner = page.locator('[role="status"]');
        await statusBanner.waitFor({ state: "visible" });
        assert.equal(await page.locator(".Toastify__toast").count(), 0, "Must not show duplicate toast alongside inline status");

        const colors = await statusBanner.evaluate((el) => {
          const cs = getComputedStyle(el);
          return { bg: cs.backgroundColor, color: cs.color, live: el.getAttribute("aria-live") };
        });
        assert.equal(colors.live, "polite");
        const ratio = contrastRatio(colors.color, colors.bg);
        assert.ok(ratio >= 4.5, `REG-P4-003 (${theme}): success banner contrast ${ratio} < 4.5`);
        metricsReport.contrast[`forgot_success_${theme}`] = { ...colors, ratio };
        assert.equal(pageErrors.length, 0);
        await context.close();
      }
      passed.push("REG-P4-003");
    }

    // -------------------------------------------------------------------------
    // REG-P4-004: Reset Password Invalid-Token Alert Contrast (Dark & Light)
    // -------------------------------------------------------------------------
    {
      for (const theme of ["dark", "light"]) {
        const { context, page, pageErrors } = await openWithTheme(browser, theme);
        await page.route("**/api/v1/auth/reset-password/validate", (route) =>
          route.fulfill({
            status: 400,
            contentType: "application/json",
            body: JSON.stringify({ success: false, statusCode: 400, message: "Invalid token." }),
          })
        );

        await page.goto(`${baseUrl}/reset-password?token=invalid-qa-token`, { waitUntil: "networkidle" });
        const alert = page.locator('[role="alert"]');
        await alert.waitFor({ state: "visible" });

        const measured = await page.evaluate(() => {
          const alertEl = document.querySelector('[role="alert"]');
          const btn = document.querySelector('button[type="button"]');
          const csAlert = getComputedStyle(alertEl);
          const csBtn = getComputedStyle(btn);
          return {
            alertBg: csAlert.backgroundColor,
            alertColor: csAlert.color,
            btnBg: csBtn.backgroundColor,
            btnColor: csBtn.color,
          };
        });

        const alertRatio = contrastRatio(measured.alertColor, measured.alertBg);
        const btnRatio = contrastRatio(measured.btnColor, measured.btnBg);
        assert.ok(alertRatio >= 4.5, `REG-P4-004 (${theme}): alert contrast ${alertRatio} < 4.5`);
        assert.ok(btnRatio >= 4.5, `REG-P4-004 (${theme}): button contrast ${btnRatio} < 4.5`);

        if (theme === "dark") {
          assert.equal(measured.alertBg, "rgb(127, 29, 29)");
          assert.equal(measured.alertColor, "rgb(252, 165, 165)");
        }

        metricsReport.contrast[`reset_invalid_${theme}`] = { ...measured, alertRatio, btnRatio };
        if (shotsDir) {
          await page.screenshot({ path: path.join(shotsDir, `after-reset-password-invalid-${theme}__390x844.png`), fullPage: true });
        }
        assert.equal(pageErrors.length, 0);
        await context.close();
      }
      passed.push("REG-P4-004");
    }

    // -------------------------------------------------------------------------
    // REG-P4-005: Reset Password Valid Inputs, Eye Toggle & Strength Contrast
    // -------------------------------------------------------------------------
    {
      for (const theme of ["dark", "light"]) {
        const { context, page, pageErrors } = await openWithTheme(browser, theme);
        await page.route("**/api/v1/auth/reset-password/validate", (route) =>
          route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { valid: true } }),
          })
        );

        await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
        await page.locator("#reset-new-password").waitFor({ state: "visible" });

        // Weak, Medium, Strong checks aligned with backend policy
        for (const [pwd, expectedLabel] of [
          ["weak123", "Weak"],
          ["aaaaaaaaaa", "Weak"], // 10 lowercase letters -> still Weak because policy requires upper/digit/special
          ["Valid@12", "Medium"], // 8 chars meeting all policy rules
          ["StrongPass@123", "Strong"], // >= 12 chars meeting all policy rules
        ]) {
          await page.fill("#reset-new-password", pwd);
          const strengthLocator = page.getByText(`Password Strength : ${expectedLabel}`, { exact: true });
          await strengthLocator.waitFor({ state: "visible" });
          const sc = await strengthLocator.evaluate((el) => {
            const card = el.closest("form")?.parentElement;
            return { fg: getComputedStyle(el).color, bg: getComputedStyle(card).backgroundColor };
          });
          const ratio = contrastRatio(sc.fg, sc.bg);
          assert.ok(ratio >= 4.5, `REG-P4-005 (${theme}, ${expectedLabel}): strength contrast ${ratio} < 4.5`);
        }

        // Toggle visibility button accessible state & input type switch
        const toggleNew = page.getByRole("button", { name: "Show new password" });
        await toggleNew.click();
        assert.equal(await page.locator("#reset-new-password").getAttribute("type"), "text");
        await page.getByRole("button", { name: "Hide new password" }).waitFor({ state: "visible" });

        const toggleConfirm = page.getByRole("button", { name: "Show confirm password" });
        await toggleConfirm.click();
        assert.equal(await page.locator("#reset-confirm-password").getAttribute("type"), "text");
        await page.getByRole("button", { name: "Hide confirm password" }).click();
        assert.equal(await page.locator("#reset-confirm-password").getAttribute("type"), "password");

        if (shotsDir) {
          await page.fill("#reset-new-password", "Valid@12");
          await page.screenshot({ path: path.join(shotsDir, `after-reset-password-valid-${theme}__390x844.png`), fullPage: true });
          await page.setViewportSize({ width: 1440, height: 900 });
          await page.screenshot({ path: path.join(shotsDir, `after-reset-password-valid-${theme}__1440x900.png`), fullPage: true });
        }

        assert.equal(pageErrors.length, 0);
        await context.close();
      }
      passed.push("REG-P4-005");
    }

    // -------------------------------------------------------------------------
    // REG-P4-006: Focus Indicators, Hover & Disabled/Loading States
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      await page.route("**/api/v1/auth/forgot-password", async (route) => {
        await new Promise((r) => setTimeout(r, 350));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: true, message: "Sent" }),
        });
      });

      await page.goto(`${baseUrl}/forgot-password`, { waitUntil: "networkidle" });
      await page.keyboard.press("Tab");
      const inputFocused = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        return { id: el.id, outlineStyle: cs.outlineStyle, outlineWidth: parseFloat(cs.outlineWidth) };
      });
      assert.equal(inputFocused.id, "forgot-email");
      assert.notEqual(inputFocused.outlineStyle, "none");
      assert.ok(inputFocused.outlineWidth >= 2);

      await page.keyboard.press("Tab");
      const btnFocused = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        return { tag: el.tagName, outlineStyle: cs.outlineStyle, outlineWidth: parseFloat(cs.outlineWidth) };
      });
      assert.equal(btnFocused.tag, "BUTTON");
      assert.notEqual(btnFocused.outlineStyle, "none");

      await page.fill("#forgot-email", "qa@example.com");
      const submitBtn = page.locator('button[type="submit"]');
      await submitBtn.click();
      await page.getByRole("button", { name: "Sending..." }).waitFor({ state: "visible" });
      await page.waitForFunction(() => {
        const el = document.querySelector('button[type="submit"]');
        return el && parseFloat(getComputedStyle(el).opacity) < 0.8;
      });
      const loadingState = await submitBtn.evaluate((el) => ({
        disabled: el.disabled,
        ariaBusy: el.getAttribute("aria-busy"),
        cursor: getComputedStyle(el).cursor,
        opacity: parseFloat(getComputedStyle(el).opacity),
      }));
      assert.equal(loadingState.disabled, true);
      assert.equal(loadingState.ariaBusy, "true");
      assert.equal(loadingState.cursor, "not-allowed");
      assert.ok(loadingState.opacity < 0.8);

      await page.locator('[role="status"]').waitFor({ state: "visible" });
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-006");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-007: Labels, Landmarks, Touch Targets & axe-core Audit
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      await page.route("**/api/v1/auth/reset-password/validate", (route) => {
        const body = route.request().postDataJSON();
        if (body?.token === SYNTHETIC_TOKEN) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) });
        }
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ success: false, message: "Invalid token." }) });
      });

      for (const routeCheck of [
        { key: "forgot_dark", path: "/forgot-password" },
        { key: "reset_valid_dark", path: `/reset-password?token=${SYNTHETIC_TOKEN}` },
        { key: "reset_invalid_dark", path: "/reset-password?token=bad-token" },
      ]) {
        await page.goto(`${baseUrl}${routeCheck.path}`, { waitUntil: "networkidle" });
        await page.waitForSelector("main h1");

        const domChecks = await page.evaluate(() => {
          const mainCount = document.querySelectorAll("main").length;
          const h1Count = document.querySelectorAll("h1").length;
          const inputs = Array.from(document.querySelectorAll("input")).map((inp) => ({
            id: inp.id,
            hasLabel: Boolean(inp.id && document.querySelector(`label[for="${inp.id}"]`)),
            autoComplete: inp.getAttribute("autocomplete"),
          }));
          const targets = Array.from(document.querySelectorAll("button, a")).map((el) => {
            const r = el.getBoundingClientRect();
            return {
              tag: el.tagName,
              label: (el.textContent || el.getAttribute("aria-label") || "").trim(),
              w: Math.round(r.width),
              h: Math.round(r.height),
            };
          });
          return { mainCount, h1Count, inputs, targets };
        });

        assert.equal(domChecks.mainCount, 1);
        assert.equal(domChecks.h1Count, 1);
        for (const inp of domChecks.inputs) {
          assert.equal(inp.hasLabel, true, `Input ${inp.id} missing label`);
          assert.ok(inp.autoComplete, `Input ${inp.id} missing autocomplete`);
        }
        for (const t of domChecks.targets) {
          assert.ok(t.w >= 44 && t.h >= 44, `Target "${t.label}" (${t.w}x${t.h}) < 44x44px`);
        }

        if (axeSource) {
          await page.addScriptTag({ content: axeSource });
          const axeResults = await page.evaluate(async () => {
            const res = await window.axe.run(document, {
              runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
            });
            return res.violations.map((v) => ({ id: v.id, impact: v.impact, count: v.nodes.length }));
          });
          metricsReport.axe[routeCheck.key] = axeResults;
          assert.equal(axeResults.length, 0, `axe-core violations on ${routeCheck.key}: ${JSON.stringify(axeResults)}`);
        }
      }

      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-007");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-008: Responsive Matrix (11 Viewports x 2 Themes) + 200% Zoom
    // -------------------------------------------------------------------------
    {
      for (const vp of VIEWPORTS) {
        for (const theme of ["dark", "light"]) {
          const { context, page, pageErrors } = await openWithTheme(browser, theme, { width: vp.width, height: vp.height });
          await page.route("**/api/v1/auth/reset-password/validate", (route) =>
            route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) })
          );

          for (const routePath of ["/forgot-password", `/reset-password?token=${SYNTHETIC_TOKEN}`]) {
            await page.goto(`${baseUrl}${routePath}`, { waitUntil: "networkidle" });
            await page.waitForSelector("main h1");
            const check = await page.evaluate(() => {
              const overflowX = document.documentElement.scrollWidth > document.documentElement.clientWidth;
              const clipped = Array.from(document.querySelectorAll("button, a, h1, p")).some(
                (el) => el.scrollWidth > el.clientWidth + 1
              );
              const targetsOk = Array.from(document.querySelectorAll("button, a")).every((el) => {
                const r = el.getBoundingClientRect();
                return r.width >= 44 && r.height >= 44;
              });
              return { overflowX, clipped, targetsOk };
            });
            assert.equal(check.overflowX, false, `Overflow on ${routePath} at ${vp.name} (${theme})`);
            assert.equal(check.clipped, false, `Clipped text on ${routePath} at ${vp.name} (${theme})`);
            assert.equal(check.targetsOk, true, `Small target on ${routePath} at ${vp.name} (${theme})`);
            metricsReport.responsive.push({ viewport: vp.name, theme, route: routePath.split("?")[0], ...check });
          }
          assert.equal(pageErrors.length, 0);
          await context.close();
        }
      }

      // 200% zoom reflow checks
      for (const zMode of [
        { name: "desktop-1280-200pct-640x360", width: 640, height: 360, zoom: 1 },
        { name: "mobile-390-css-zoom-2", width: 390, height: 844, zoom: 2 },
      ]) {
        const { context, page, pageErrors } = await openWithTheme(browser, "dark", { width: zMode.width, height: zMode.height });
        await page.route("**/api/v1/auth/reset-password/validate", (route) =>
          route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) })
        );
        for (const routePath of ["/forgot-password", `/reset-password?token=${SYNTHETIC_TOKEN}`]) {
          await page.goto(`${baseUrl}${routePath}`, { waitUntil: "networkidle" });
          await page.waitForSelector("main h1");
          if (zMode.zoom !== 1) {
            await page.evaluate((z) => {
              document.documentElement.style.zoom = String(z);
            }, zMode.zoom);
          }
          const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
          assert.equal(overflowX, false, `Zoom overflow on ${routePath} in ${zMode.name}`);
          metricsReport.zoom200.push({ mode: zMode.name, route: routePath.split("?")[0], overflowX });
        }
        assert.equal(pageErrors.length, 0);
        await context.close();
      }
      passed.push("REG-P4-008");
    }

    // -------------------------------------------------------------------------
    // REG-P4-009: Valid Reset Token Flow
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let validateCount = 0;
      await page.route("**/api/v1/auth/reset-password/validate", (route) => {
        validateCount += 1;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) });
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.locator("#reset-new-password").waitFor({ state: "visible" });
      assert.equal(validateCount, 1);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-009");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-010: Missing & Whitespace Query Token
    // -------------------------------------------------------------------------
    {
      for (const query of ["", "?token=%20%20%20"]) {
        const { context, page, pageErrors } = await openWithTheme(browser, "dark");
        let apiCalled = false;
        await page.route("**/api/v1/auth/reset-password/validate", (route) => {
          apiCalled = true;
          return route.abort();
        });
        await page.goto(`${baseUrl}/reset-password${query}`, { waitUntil: "networkidle" });
        await page.getByRole("alert").filter({ hasText: /invalid or missing/i }).waitFor({ state: "visible" });
        await page.getByRole("button", { name: "Request New Reset Link" }).waitFor({ state: "visible" });
        assert.equal(apiCalled, false);
        assert.equal(pageErrors.length, 0);
        await context.close();
      }
      passed.push("REG-P4-010");
    }

    // -------------------------------------------------------------------------
    // REG-P4-011: Invalid & Already-Used Token (400 Invalid token.)
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ success: false, statusCode: 400, message: "Invalid token." }) })
      );
      await page.goto(`${baseUrl}/reset-password?token=used.token`, { waitUntil: "networkidle" });
      await page.getByRole("alert").filter({ hasText: "This password reset link is invalid or has expired." }).waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Request New Reset Link" }).waitFor({ state: "visible" });
      assert.equal(await page.getByRole("button", { name: "Try Again" }).count(), 0);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-011");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-012: Expired Token (400 Token has expired.)
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ success: false, statusCode: 400, message: "Token has expired." }) })
      );
      await page.goto(`${baseUrl}/reset-password?token=expired.token`, { waitUntil: "networkidle" });
      await page.getByRole("alert").filter({ hasText: /expired/i }).waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Request New Reset Link" }).waitFor({ state: "visible" });
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-012");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-013: HTTP 500 & 502 HTML on Validate -> Try Again Recovers
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let attempt = 0;
      await page.route("**/api/v1/auth/reset-password/validate", (route) => {
        attempt += 1;
        if (attempt === 1) {
          return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false, message: "Internal Server Error" }) });
        }
        if (attempt === 2) {
          return route.fulfill({ status: 502, contentType: "text/html", body: "<html><body>502 Bad Gateway</body></html>" });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) });
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      const serverAlert = page.getByRole("alert").filter({ hasText: "We're having trouble processing your request. Please try again later." });
      await serverAlert.waitFor({ state: "visible" });
      assert.equal(await page.getByText(/invalid or has already been used/i).count(), 0);
      if (shotsDir) {
        await page.screenshot({ path: path.join(shotsDir, "after-reset-password-500-retry__390x844.png"), fullPage: true });
      }

      // First retry hits 502 HTML -> still retryable
      await page.getByRole("button", { name: "Try Again" }).click();
      await serverAlert.waitFor({ state: "visible" });

      // Second retry hits 200 -> recovers cleanly into password form!
      await page.getByRole("button", { name: "Try Again" }).click();
      await page.locator("#reset-new-password").waitFor({ state: "visible" });
      assert.equal(attempt, 3);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-013");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-014: Network Disconnection & Timeout on Validate -> Retry Recovers
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let attempt = 0;
      await page.route("**/api/v1/auth/reset-password/validate", (route) => {
        attempt += 1;
        if (attempt === 1) return route.abort("internetdisconnected");
        if (attempt === 2) return route.abort("timedout");
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) });
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.getByRole("alert").filter({ hasText: "Unable to connect. Check your internet connection and try again." }).waitFor({ state: "visible" });
      if (shotsDir) {
        await page.screenshot({ path: path.join(shotsDir, "after-reset-password-offline-retry__390x844.png"), fullPage: true });
      }

      await page.getByRole("button", { name: "Try Again" }).click();
      await page.getByRole("alert").filter({ hasText: /timed out/i }).waitFor({ state: "visible" });

      await page.getByRole("button", { name: "Try Again" }).click();
      await page.locator("#reset-new-password").waitFor({ state: "visible" });
      assert.equal(attempt, 3);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-014");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-015: HTTP 429 Rate Limiting on Validate & Forgot Password
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({ success: false, statusCode: 429, message: "Too many password reset validation attempts." }),
        })
      );
      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.getByRole("alert").filter({ hasText: "Too many attempts. Please wait before trying again." }).waitFor({ state: "visible" });
      if (shotsDir) {
        await page.screenshot({ path: path.join(shotsDir, "after-reset-password-429-rate-limit__390x844.png"), fullPage: true });
      }

      await page.route("**/api/v1/auth/forgot-password", (route) =>
        route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ success: false, statusCode: 429, message: "Too many requests" }) })
      );
      await page.goto(`${baseUrl}/forgot-password`, { waitUntil: "networkidle" });
      await page.fill("#forgot-email", "qa@example.com");
      await page.click('button[type="submit"]');
      await page.getByRole("alert").filter({ hasText: "Too many attempts. Please wait before trying again." }).waitFor({ state: "visible" });

      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-015");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-016: HTTP 401, 403, 404 & Malformed 200 on Validate
    // -------------------------------------------------------------------------
    {
      for (const mockRes of [
        { status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Unauthorized" }) },
        { status: 403, contentType: "application/json", body: JSON.stringify({ success: false, message: "Forbidden" }) },
        { status: 404, contentType: "application/json", body: JSON.stringify({ success: false, message: "Route not found" }) },
        { status: 200, contentType: "text/html", body: "<html><body>OK</body></html>" },
      ]) {
        const { context, page, pageErrors } = await openWithTheme(browser, "dark");
        await page.route("**/api/v1/auth/reset-password/validate", (route) => route.fulfill(mockRes));
        await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
        await page.getByRole("alert").filter({ hasText: "We're having trouble processing your request. Please try again later." }).waitFor({ state: "visible" });
        await page.getByRole("button", { name: "Try Again" }).waitFor({ state: "visible" });
        assert.equal(await page.getByText(/invalid or has already been used/i).count(), 0);
        assert.equal(pageErrors.length, 0);
        await context.close();
      }
      passed.push("REG-P4-016");
    }

    // -------------------------------------------------------------------------
    // REG-P4-017: Request Cancellation & Stale Response Protection
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let resolveOld;
      const oldGate = new Promise((r) => {
        resolveOld = r;
      });

      await page.route("**/api/v1/auth/reset-password/validate", async (route) => {
        const body = route.request().postDataJSON();
        if (body?.token === "old.token") {
          await oldGate;
          return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ success: false, message: "Invalid token." }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) });
      });

      await page.goto(`${baseUrl}/reset-password?token=old.token`, { waitUntil: "domcontentloaded" });
      await page.getByText("Verifying reset link...").waitFor({ state: "visible" });
      await page.goto(`${baseUrl}/reset-password?token=new.token`, { waitUntil: "networkidle" });
      await page.locator("#reset-new-password").waitFor({ state: "visible" });
      resolveOld();
      await page.waitForFunction(() => Boolean(document.getElementById("reset-new-password")));
      assert.equal(await page.getByRole("alert").count(), 0);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-017");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-018: Client & Server 400 Password Policy Validation + Mismatch
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let submitCount = 0;
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) })
      );
      await page.route("**/api/v1/auth/reset-password", (route) => {
        submitCount += 1;
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            statusCode: 400,
            message: "Validation Failed",
            errors: { password: "Password must contain uppercase, lowercase, number and special character." },
          }),
        });
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.locator("#reset-new-password").waitFor({ state: "visible" });

      // Empty submit -> inline validation without API call
      await page.click('button[type="submit"]');
      await page.locator("#reset-new-password-error").filter({ hasText: "Password is required." }).waitFor({ state: "visible" });
      await page.locator("#reset-confirm-password-error").filter({ hasText: "Confirm password is required." }).waitFor({ state: "visible" });
      assert.equal(submitCount, 0);

      // Too short / missing special char / >20 chars / mismatch
      await page.fill("#reset-new-password", "Abcdefg1"); // 8 chars, missing special char
      await page.fill("#reset-confirm-password", "Abcdefg1");
      await page.click('button[type="submit"]');
      await page.locator("#reset-new-password-error").filter({ hasText: /uppercase, lowercase, number and special character/i }).waitFor({ state: "visible" });
      assert.equal(submitCount, 0);

      await page.fill("#reset-new-password", "Abcdefgh1234567890@!X"); // 21 chars
      await page.fill("#reset-confirm-password", "Abcdefgh1234567890@!X");
      await page.click('button[type="submit"]');
      await page.locator("#reset-new-password-error").filter({ hasText: "Password cannot exceed 20 characters." }).waitFor({ state: "visible" });
      assert.equal(submitCount, 0);

      // Valid password policy + mismatch
      await page.fill("#reset-new-password", "ValidPass@1");
      await page.fill("#reset-confirm-password", "Different@1");
      await page.click('button[type="submit"]');
      await page.locator("#reset-confirm-password-error").filter({ hasText: "Passwords do not match." }).waitFor({ state: "visible" });
      assert.equal(submitCount, 0);

      // Server-side 400 validation response displays inline password error (never generic toast with no highlight)
      await page.fill("#reset-confirm-password", "ValidPass@1");
      await page.click('button[type="submit"]');
      await page.locator("#reset-new-password-error").filter({ hasText: /uppercase, lowercase, number and special character/i }).waitFor({ state: "visible" });
      assert.equal(submitCount, 1);
      assert.equal(await page.locator(".Toastify__toast").count(), 0);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-018");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-019: Server 500 & Timeout on Password Submit (No Auto-Retry)
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let submitAttempts = 0;
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) })
      );
      await page.route("**/api/v1/auth/reset-password", (route) => {
        submitAttempts += 1;
        if (submitAttempts === 1) {
          return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false, message: "Internal Server Error" }) });
        }
        return route.abort("timedout");
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.fill("#reset-new-password", "ValidPass@1");
      await page.fill("#reset-confirm-password", "ValidPass@1");
      await page.click('button[type="submit"]');

      await page.getByRole("alert").filter({ hasText: "We're having trouble processing your request. Please try again later." }).waitFor({ state: "visible" });
      assert.equal(submitAttempts, 1, "Must never auto-retry password update on 500");

      // Manual resubmit hits timeout -> uncertain outcome guidance + Try Signing In option
      await page.click('button[type="submit"]');
      await page.getByRole("alert").filter({ hasText: /timed out before we could confirm whether your password was updated/i }).waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Try Signing In" }).waitFor({ state: "visible" });
      assert.equal(submitAttempts, 2, "Must never auto-retry password update on timeout");
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-019");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-020: Duplicate Submission Prevention (Forgot & Reset)
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let forgotCount = 0;
      let resetCount = 0;
      await page.route("**/api/v1/auth/forgot-password", async (route) => {
        forgotCount += 1;
        await new Promise((r) => setTimeout(r, 300));
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, message: "Sent" }) });
      });
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) })
      );
      await page.route("**/api/v1/auth/reset-password", async (route) => {
        resetCount += 1;
        await new Promise((r) => setTimeout(r, 300));
        return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false, message: "Server Error" }) });
      });

      await page.goto(`${baseUrl}/forgot-password`, { waitUntil: "networkidle" });
      await page.fill("#forgot-email", "qa@example.com");
      await page.locator('button[type="submit"]').dblclick();
      await page.locator('[role="status"]').waitFor({ state: "visible" });
      assert.equal(forgotCount, 1);

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.fill("#reset-new-password", "ValidPass@1");
      await page.fill("#reset-confirm-password", "ValidPass@1");
      await page.locator('button[type="submit"]').dblclick();
      await page.getByRole("alert").waitFor({ state: "visible" });
      assert.equal(resetCount, 1);

      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-020");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-021: Successful Password Reset, Session Clear & Clean Redirect
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      await page.addInitScript(() => {
        localStorage.setItem("token", "stale-jwt");
        localStorage.setItem("refreshToken", "stale-refresh");
        localStorage.setItem("user", JSON.stringify({ id: "1", role: "TENANT_ADMIN" }));
      });
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) })
      );
      await page.route("**/api/v1/auth/reset-password", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, message: "Password reset successfully." }) })
      );

      let flashedErrorAlert = false;
      await page.exposeFunction("__recordErrorAlert", () => {
        flashedErrorAlert = true;
      });
      await page.addInitScript(() => {
        const obs = new MutationObserver(() => {
          const alert = document.querySelector('[role="alert"]');
          if (alert && /invalid|expired/i.test(alert.textContent || "")) {
            window.__recordErrorAlert();
          }
        });
        window.addEventListener("DOMContentLoaded", () => {
          obs.observe(document.body, { childList: true, subtree: true });
        });
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.fill("#reset-new-password", "ValidPass@1");
      await page.fill("#reset-confirm-password", "ValidPass@1");
      await page.click('button[type="submit"]');

      await page.waitForURL("**/login");
      await page.getByText("Welcome Back").waitFor({ state: "visible" });
      assert.equal(flashedErrorAlert, false, "Must never flash invalid-token error alert after successful reset");

      const storageCleared = await page.evaluate(() => ({
        token: localStorage.getItem("token"),
        refreshToken: localStorage.getItem("refreshToken"),
        user: localStorage.getItem("user"),
      }));
      assert.deepEqual(storageCleared, { token: null, refreshToken: null, user: null });
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-021");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-022: Browser Refresh & BFCache pageshow Re-Validation
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let consumed = false;
      await page.route("**/api/v1/auth/reset-password/validate", (route) => {
        if (consumed) {
          return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ success: false, message: "Invalid token." }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) });
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.fill("#reset-new-password", "ValidPass@1");
      consumed = true;

      // Synthetic BFCache restore (pageshow persisted=true) clears passwords & revalidates
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      await page.getByRole("alert").filter({ hasText: "This password reset link is invalid or has expired." }).waitFor({ state: "visible" });

      // Refresh also stays on invalid state
      await page.reload({ waitUntil: "networkidle" });
      await page.getByRole("alert").filter({ hasText: "This password reset link is invalid or has expired." }).waitFor({ state: "visible" });
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-022");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-023: Forgot Password Enumeration Protection & Client Validation
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      let requestCount = 0;
      await page.route("**/api/v1/auth/forgot-password", (route) => {
        requestCount += 1;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            message: "If an account exists with this email, a password reset link has been sent.",
          }),
        });
      });

      await page.goto(`${baseUrl}/forgot-password`, { waitUntil: "networkidle" });
      // Empty submit
      await page.click('button[type="submit"]');
      await page.locator("#forgot-email-error").filter({ hasText: "Email is required." }).waitFor({ state: "visible" });
      assert.equal(requestCount, 0);

      // Malformed email
      await page.fill("#forgot-email", "not-an-email");
      await page.click('button[type="submit"]');
      await page.locator("#forgot-email-error").filter({ hasText: "Please enter a valid email address." }).waitFor({ state: "visible" });
      assert.equal(requestCount, 0);

      // Both registered and unregistered emails render identical generic message
      for (const email of ["registered@example.com", "unknown@example.com"]) {
        await page.fill("#forgot-email", email);
        await page.click('button[type="submit"]');
        await page.locator('[role="status"]').filter({
          hasText: "If an account exists with this email, a password reset link has been sent.",
        }).waitFor({ state: "visible" });
      }
      assert.equal(requestCount, 2);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-023");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-024: Security Sanitization & Log/Storage Hygiene
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors, consoleMessages } = await openWithTheme(browser, "dark");
      const secretPwd = "Untrimmed@123 "; // trailing space must NOT be trimmed
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message: "MongoServerError: ECONNREFUSED mongodb+srv://admin:secret@cluster0.mongodb.net/db at /app/src/services/auth.service.js:12",
          }),
        })
      );

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      const alertText = await page.getByRole("alert").textContent();
      assert.equal(alertText.includes("MongoServerError"), false);
      assert.equal(alertText.includes("mongodb"), false);
      assert.equal(alertText.includes("/app/src"), false);
      assert.equal(alertText.includes(SYNTHETIC_TOKEN), false);

      // Re-route to verify password is sent untrimmed and not stored in localStorage/sessionStorage
      let submittedPassword = null;
      await page.unroute("**/api/v1/auth/reset-password/validate");
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) })
      );
      await page.route("**/api/v1/auth/reset-password", (route) => {
        submittedPassword = route.request().postDataJSON()?.password;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, message: "Password reset successfully." }) });
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      await page.fill("#reset-new-password", secretPwd);
      await page.fill("#reset-confirm-password", secretPwd);
      await page.click('button[type="submit"]');
      await page.waitForURL("**/login");

      assert.equal(submittedPassword, secretPwd, "Password must not be trimmed");
      const storageDump = await page.evaluate(() => JSON.stringify({ local: localStorage, session: sessionStorage }));
      assert.equal(storageDump.includes(SYNTHETIC_TOKEN), false);
      assert.equal(storageDump.includes(secretPwd), false);
      assert.equal(consoleMessages.join("\n").includes(secretPwd), false);
      assert.equal(consoleMessages.join("\n").includes(SYNTHETIC_TOKEN), false);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-024");
      await context.close();
    }

    // -------------------------------------------------------------------------
    // REG-P4-025: Exact Password Policy Boundary Acceptance (8 & 20 chars)
    // -------------------------------------------------------------------------
    {
      const { context, page, pageErrors } = await openWithTheme(browser, "dark");
      const sentPasswords = [];
      await page.route("**/api/v1/auth/reset-password/validate", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { valid: true } }) })
      );
      await page.route("**/api/v1/auth/reset-password", (route) => {
        sentPasswords.push(route.request().postDataJSON()?.password);
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ success: false, message: "Validation Failed", errors: { password: "Test stop" } }) });
      });

      await page.goto(`${baseUrl}/reset-password?token=${SYNTHETIC_TOKEN}`, { waitUntil: "networkidle" });
      for (const boundaryPwd of ["Abcdef1@", "Abcdef1@901234567890"]) {
        assert.ok(boundaryPwd.length === 8 || boundaryPwd.length === 20);
        await page.fill("#reset-new-password", boundaryPwd);
        await page.fill("#reset-confirm-password", boundaryPwd);
        await page.click('button[type="submit"]');
        await page.locator("#reset-new-password-error").filter({ hasText: "Test stop" }).waitFor({ state: "visible" });
      }
      assert.deepEqual(sentPasswords, ["Abcdef1@", "Abcdef1@901234567890"]);
      assert.equal(pageErrors.length, 0);
      passed.push("REG-P4-025");
      await context.close();
    }

    assert.equal(passed.length, 25, `Expected 25 passed tests, got ${passed.length}`);
    if (resultsDir) {
      fs.writeFileSync(
        path.join(resultsDir, "phase4-e2e-results.json"),
        JSON.stringify({ passedCount: passed.length, passed, metricsReport }, null, 2)
      );
    }
    console.log(`PASS: All ${passed.length} Phase 4 regression tests passed (${passed.join(", ")})`);
  } finally {
    if (browser) await browser.close();
    previewProc.kill("SIGTERM");
  }
};

run().catch((err) => {
  console.error("Phase 4 E2E tests failed:", err);
  process.exit(1);
});
