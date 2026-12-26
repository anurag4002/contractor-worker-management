import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { chromium } from "playwright";

const SCREENSHOT_DIR = process.env.PRIVACY_SCREENSHOT_DIR || "";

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
      // Wait until preview server responds
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
};

const assertNoHorizontalOverflow = async (page, label) => {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth,
    `Horizontal overflow detected on ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  );
};

const run = async () => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const previewProc = spawn(
    "npx",
    ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    {
      cwd: process.cwd(),
      stdio: "ignore",
      detached: false,
    }
  );

  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await chromium.launch({ headless: true });

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Mock Google GSI & subscription check so /login and /register render cleanly offline
    await page.route("https://accounts.google.com/gsi/client*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: "window.google={accounts:{id:{initialize(){},renderButton(c){if(c){const b=document.createElement('button');b.type='button';b.textContent='Continue with Google';c.appendChild(b);}},prompt(){}}}};",
      })
    );
    await page.route("**/api/v1/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: {} }),
      })
    );

    // 1. Direct navigation to /privacy-policy without authentication
    await page.goto(`${baseUrl}/privacy-policy`, { waitUntil: "networkidle" });
    assert.equal(new URL(page.url()).pathname, "/privacy-policy");
    assert.equal(await page.title(), "Privacy Policy | Contractor Worker Management System");

    const metaDescription = await page
      .locator('meta[name="description"]')
      .getAttribute("content");
    assert.ok(metaDescription && metaDescription.includes("Privacy Policy"));

    await page.getByRole("heading", { level: 1, name: "Privacy Policy" }).waitFor({ state: "visible" });
    assert.ok(await page.getByText("Last Updated:").isVisible());
    assert.ok(
      await page.locator('a[href="https://myaccount.google.com/connections"]').first().isVisible()
    );

    for (let i = 1; i <= 17; i += 1) {
      const heading = page.locator("article h2", { hasText: new RegExp(`^${i}\\.\\s`) });
      assert.equal(await heading.count(), 1, `Expected section ${i} heading`);
    }

    // TOC navigation works
    await page.getByRole("link", { name: "3. Google Sign-In & Google User Data" }).click();
    assert.ok(page.url().includes("#google-user-data"));

    // Direct refresh works
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(new URL(page.url()).pathname, "/privacy-policy");
    await assertNoHorizontalOverflow(page, "privacy-policy desktop dark");

    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "privacy-policy-desktop-dark.png"),
        fullPage: false,
      });
    }

    // Theme toggle works (switch to light)
    await page.getByRole("button", { name: "Toggle theme" }).click();
    const isLight = await page.evaluate(() => document.documentElement.classList.contains("light"));
    assert.equal(isLight, true);
    await page.waitForTimeout(350);
    await assertNoHorizontalOverflow(page, "privacy-policy desktop light");

    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "privacy-policy-desktop-light.png"),
        fullPage: false,
      });
    }

    // Tablet viewport overflow check
    await page.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(page, "privacy-policy tablet");

    // Mobile viewport overflow check
    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page, "privacy-policy mobile");

    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "privacy-policy-mobile.png"),
        fullPage: false,
      });
    }

    // Back to Home navigation
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("link", { name: "Back to Home" }).click();
    await page.waitForURL(`${baseUrl}/`);

    // 2. Homepage footer Privacy Policy link
    const footerPrivacyLink = page.locator('footer a[href="/privacy-policy"]').first();
    await footerPrivacyLink.scrollIntoViewIfNeeded();
    assert.equal(await footerPrivacyLink.isVisible(), true);
    await footerPrivacyLink.click();
    await page.waitForURL(`${baseUrl}/privacy-policy`);

    // 3. Login page Privacy Policy link + existing login form intact
    await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
    assert.equal(await page.locator('input[name="email"]').isVisible(), true);
    assert.equal(await page.locator('input[name="password"]').isVisible(), true);
    assert.equal(await page.getByRole("button", { name: "Sign in" }).isVisible(), true);
    const loginPrivacyLink = page.locator('a[href="/privacy-policy"]');
    assert.equal(await loginPrivacyLink.isVisible(), true);
    await assertNoHorizontalOverflow(page, "login desktop");
    await loginPrivacyLink.click();
    await page.waitForURL(`${baseUrl}/privacy-policy`);

    // 4. Register page Privacy Policy link + existing registration form intact
    await page.goto(`${baseUrl}/register`, { waitUntil: "networkidle" });
    assert.equal(await page.locator('input[name="companyName"]').isVisible(), true);
    assert.equal(await page.locator('input[name="fullName"]').isVisible(), true);
    assert.equal(await page.locator('input[name="email"]').isVisible(), true);
    assert.equal(await page.getByRole("button", { name: "Start Free Trial" }).isVisible(), true);
    const registerPrivacyLink = page.locator('a[href="/privacy-policy"]');
    assert.equal(await registerPrivacyLink.isVisible(), true);
    await assertNoHorizontalOverflow(page, "register desktop");
    await registerPrivacyLink.click();
    await page.waitForURL(`${baseUrl}/privacy-policy`);

    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join("; ")}`);

    console.log("PASS: All Privacy Policy route, content, navigation, theme, and responsive checks passed!");
    await context.close();
  } finally {
    if (browser) await browser.close();
    previewProc.kill("SIGTERM");
  }
};

run().catch((err) => {
  console.error("Privacy Policy verification failed:", err);
  process.exit(1);
});
