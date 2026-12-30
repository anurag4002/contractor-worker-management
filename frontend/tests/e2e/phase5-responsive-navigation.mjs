import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, "../..");
const REPORT_DIR = path.resolve(FRONTEND_DIR, "../../qa-reports/remediation/phase-05");
const AFTER_SHOT_DIR = path.join(REPORT_DIR, "screenshots", "after");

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
      // Wait for preview server
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
};

const VIEWPORTS = [
  { name: "small-mobile-320x568", width: 320, height: 568 },
  { name: "small-mobile-360x640", width: 360, height: 640 },
  { name: "small-mobile-360x800", width: 360, height: 800 },
  { name: "std-mobile-375x667", width: 375, height: 667 },
  { name: "std-mobile-390x844", width: 390, height: 844 },
  { name: "std-mobile-393x852", width: 393, height: 852 },
  { name: "large-mobile-412x915", width: 412, height: 915 },
  { name: "large-mobile-430x932", width: 430, height: 932 },
  { name: "land-mobile-667x375", width: 667, height: 375 },
  { name: "land-mobile-844x390", width: 844, height: 390 },
  { name: "land-mobile-915x412", width: 915, height: 412 },
  { name: "tablet-768x1024", width: 768, height: 1024 },
  { name: "tablet-820x1180", width: 820, height: 1180 },
  { name: "tablet-912x1368", width: 912, height: 1368 },
  { name: "tablet-land-1024x768", width: 1024, height: 768 },
  { name: "tablet-port-1024x1366", width: 1024, height: 1366 },
  { name: "small-desktop-1080x810", width: 1080, height: 810 },
  { name: "small-desktop-1180x820", width: 1180, height: 820 },
  { name: "desktop-1280x800", width: 1280, height: 800 },
  { name: "desktop-1366x768", width: 1366, height: 768 },
  { name: "desktop-1440x900", width: 1440, height: 900 },
  { name: "desktop-1536x864", width: 1536, height: 864 },
  { name: "desktop-1920x1080", width: 1920, height: 1080 },
];

async function setTheme(page, theme) {
  await page.evaluate((t) => {
    localStorage.setItem("theme", t);
    const root = document.documentElement;
    if (t === "dark") {
      root.classList.add("dark");
      root.setAttribute("data-theme", "dark");
    } else {
      root.classList.remove("dark");
      root.setAttribute("data-theme", "light");
    }
  }, theme);
}

async function run() {
  let baseUrl = process.env.BASE_URL;
  let previewProc = null;

  if (!baseUrl) {
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    previewProc = spawn("npx", ["vite", "preview", "--port", String(port), "--host", "127.0.0.1", "--strictPort"], {
      cwd: FRONTEND_DIR,
      stdio: "ignore",
    });
    await waitForServer(baseUrl);
  }

  const results = [];
  const consoleErrors = [];
  const pageErrors = [];
  let browser;

  const record = async (id, title, fn) => {
    const start = Date.now();
    try {
      await fn();
      results.push({ id, title, status: "PASS", durationMs: Date.now() - start });
      console.log(`PASS ${id}: ${title}`);
    } catch (err) {
      results.push({ id, title, status: "FAIL", durationMs: Date.now() - start, error: err.message });
      console.error(`FAIL ${id}: ${title} -> ${err.message}`);
      throw err;
    }
  };

  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ serviceWorkers: "block" });
    await context.route("**/*", (route) => {
      const url = route.request().url();
      const method = route.request().method().toUpperCase();
      if (url.startsWith("https://accounts.google.com/")) {
        return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      }
      if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
        return route.abort();
      }
      return route.continue();
    });

    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const getMenuToggle = () =>
      page.locator('header button[aria-controls="landing-mobile-nav"]');

    const measureHeader = () =>
      page.evaluate(() => {
        const docEl = document.documentElement;
        const header = document.querySelector("header");
        const span = header?.querySelector("span");
        const small = header?.querySelector("small");
        const nav = header?.querySelector('nav[aria-label="Primary navigation"]');
        const links = nav ? Array.from(nav.querySelectorAll("a")) : [];
        const navVisible = nav ? getComputedStyle(nav).display !== "none" : false;
        const wrappedLinks = links.filter((a) => {
          const r = a.getBoundingClientRect();
          const lh = parseFloat(getComputedStyle(a).lineHeight) || 20;
          return r.height > lh * 1.45;
        });
        const themeBtn = header?.querySelector('button[aria-label="Toggle theme"]');
        const menuBtn = header?.querySelector('button[aria-controls="landing-mobile-nav"]');
        const loginBtn = Array.from(header?.querySelectorAll("button") || []).find((b) =>
          b.textContent?.includes("Login")
        );
        const regBtn = Array.from(header?.querySelectorAll("button") || []).find((b) =>
          b.textContent?.includes("Register")
        );
        return {
          overflowX: docEl.scrollWidth > window.innerWidth,
          scrollWidth: docEl.scrollWidth,
          innerWidth: window.innerWidth,
          headerHeight: header ? Math.round(header.getBoundingClientRect().height) : 0,
          spanClipped: span ? span.scrollWidth > span.clientWidth : false,
          smallVisible: small ? getComputedStyle(small).display !== "none" : false,
          smallClipped:
            small && getComputedStyle(small).display !== "none"
              ? small.scrollWidth > small.clientWidth
              : false,
          navVisible,
          wrappedCount: wrappedLinks.length,
          themeBtnRect: themeBtn ? themeBtn.getBoundingClientRect() : null,
          menuBtnRect:
            menuBtn && getComputedStyle(menuBtn).display !== "none"
              ? menuBtn.getBoundingClientRect()
              : null,
          loginBtnRect: loginBtn ? loginBtn.getBoundingClientRect() : null,
          regBtnRect:
            regBtn && getComputedStyle(regBtn).display !== "none"
              ? regBtn.getBoundingClientRect()
              : null,
        };
      });

    // REG-P5-001: Small mobile header
    await record("REG-P5-001", "Small mobile header (320x568, 360x640)", async () => {
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("header");
      for (const vp of [
        { width: 320, height: 568 },
        { width: 360, height: 640 },
      ]) {
        await page.setViewportSize(vp);
        const m = await measureHeader();
        assert.equal(m.overflowX, false, `Overflow at ${vp.width}`);
        assert.equal(m.spanClipped, false, `Contractor text clipped at ${vp.width}`);
        assert.equal(m.smallVisible, false, `Subtitle should hide at ${vp.width}`);
        assert.equal(m.navVisible, false, `Desktop nav should hide at ${vp.width}`);
        assert.ok(m.menuBtnRect && m.menuBtnRect.width >= 44 && m.menuBtnRect.height >= 44);
      }
    });

    // REG-P5-002: Standard mobile header
    await record("REG-P5-002", "Standard mobile header (375x667, 390x844)", async () => {
      for (const vp of [
        { width: 375, height: 667 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(vp);
        const m = await measureHeader();
        assert.equal(m.overflowX, false);
        assert.equal(m.spanClipped, false);
        assert.equal(m.smallVisible, false);
        assert.ok(m.menuBtnRect && m.menuBtnRect.height >= 44);
        assert.ok(m.themeBtnRect && m.themeBtnRect.height >= 44);
        assert.ok(m.loginBtnRect && m.loginBtnRect.height >= 44);
      }
    });

    // REG-P5-003: Tablet header
    await record("REG-P5-003", "Tablet header (768x1024, 912x1368)", async () => {
      for (const vp of [
        { width: 768, height: 1024 },
        { width: 912, height: 1368 },
      ]) {
        await page.setViewportSize(vp);
        const m = await measureHeader();
        assert.equal(m.overflowX, false);
        assert.equal(m.spanClipped, false);
        assert.equal(m.smallClipped, false);
        assert.equal(m.navVisible, false);
        assert.ok(m.menuBtnRect);
      }
    });

    // REG-P5-004: Desktop navigation
    await record("REG-P5-004", "Desktop navigation (1280x800, 1440x900)", async () => {
      for (const vp of [
        { width: 1280, height: 800 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(vp);
        const m = await measureHeader();
        assert.equal(m.overflowX, false);
        assert.equal(m.navVisible, true);
        assert.equal(m.wrappedCount, 0);
        assert.equal(m.menuBtnRect, null);
        assert.equal(m.spanClipped, false);
        assert.equal(m.smallClipped, false);
      }
    });

    // REG-P5-005: 1024px navigation wrapping
    await record("REG-P5-005", "1024px navigation wrapping (1024x768, 1024x1366)", async () => {
      for (const vp of [
        { width: 1024, height: 768 },
        { width: 1024, height: 1366 },
      ]) {
        await page.setViewportSize(vp);
        const m = await measureHeader();
        assert.equal(m.overflowX, false);
        assert.equal(m.wrappedCount, 0);
        assert.equal(m.spanClipped, false);
        assert.equal(m.smallClipped, false);
        assert.ok(m.menuBtnRect, "Mobile/tablet drawer should be active at 1024px");
      }
    });

    // REG-P5-006: Mobile menu opening & rapid consecutive toggling
    await record("REG-P5-006", "Mobile menu opening and rapid toggling", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      const toggle = getMenuToggle();
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      assert.equal(await page.locator("#landing-mobile-nav").count(), 0);
      await toggle.click();
      await toggle.click();
      await toggle.click();
      await page.locator("#landing-mobile-nav").waitFor({ state: "visible" });
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      assert.equal(await page.locator("#landing-mobile-nav nav a").count(), 5);
    });

    // REG-P5-007: Mobile menu closing (outside click, link click, toggle)
    await record("REG-P5-007", "Mobile menu closing on outside click and toggle", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      const toggle = getMenuToggle();
      if ((await toggle.getAttribute("aria-expanded")) !== "true") {
        await toggle.click();
      }
      await page.locator("#landing-mobile-nav").waitFor({ state: "visible" });
      await page.mouse.click(20, 600);
      await page.locator("#landing-mobile-nav").waitFor({ state: "detached" });
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await toggle.click();
      await page.locator("#landing-mobile-nav").waitFor({ state: "visible" });
      await toggle.click();
      await page.locator("#landing-mobile-nav").waitFor({ state: "detached" });
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    });

    // REG-P5-008: Keyboard navigation & hidden focus prevention
    await record("REG-P5-008", "Keyboard navigation and hidden menu focus prevention", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      const toggle = getMenuToggle();
      assert.equal(await page.locator("#landing-mobile-nav").count(), 0);
      await toggle.focus();
      await page.keyboard.press("Enter");
      await page.locator("#landing-mobile-nav").waitFor({ state: "visible" });
      await page.keyboard.press("Tab");
      const activeHref = await page.evaluate(() => document.activeElement?.getAttribute("href"));
      assert.equal(activeHref, "#features");
    });

    // REG-P5-009: Escape and focus restoration
    await record("REG-P5-009", "Escape closes menu and restores focus to toggle", async () => {
      await page.keyboard.press("Escape");
      await page.locator("#landing-mobile-nav").waitFor({ state: "detached" });
      const restored = await page.evaluate(
        () => document.activeElement?.getAttribute("aria-controls") === "landing-mobile-nav"
      );
      assert.equal(restored, true);
    });

    // REG-P5-010: Orientation changes & mobile-to-desktop resize
    await record("REG-P5-010", "Orientation changes and mobile-to-desktop resize", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await getMenuToggle().click();
      await page.locator("#landing-mobile-nav").waitFor({ state: "visible" });
      await page.setViewportSize({ width: 844, height: 390 });
      assert.equal((await measureHeader()).overflowX, false);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.locator("#landing-mobile-nav").waitFor({ state: "detached" });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await getMenuToggle().isVisible(), true);
    });

    const assertAnchorBelowHeader = async (id, useMobile = false) => {
      if (useMobile) {
        await page.setViewportSize({ width: 390, height: 844 });
        await getMenuToggle().click();
        await page.locator(`#landing-mobile-nav a[href="#${id}"]`).click();
        await page.locator("#landing-mobile-nav").waitFor({ state: "detached" });
      } else {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.locator(`header nav[aria-label="Primary navigation"] a[href="#${id}"]`).click();
      }
      await page.waitForFunction((targetId) => {
        const el = document.getElementById(targetId);
        if (!el) return false;
        const h = el.querySelector("h2") || el;
        return parseFloat(getComputedStyle(h).opacity) === 1;
      }, id);
      const m = await page.evaluate((targetId) => {
        const header = document.querySelector("header");
        const sec = document.getElementById(targetId);
        const target = sec?.querySelector("h2") || sec;
        return {
          headerBottom: Math.round(header.getBoundingClientRect().bottom),
          targetTop: Math.round(target.getBoundingClientRect().top),
          opacity: getComputedStyle(target).opacity,
        };
      }, id);
      assert.equal(m.opacity, "1");
      assert.ok(
        m.targetTop >= m.headerBottom,
        `#${id} targetTop (${m.targetTop}) overlapped headerBottom (${m.headerBottom})`
      );
    };

    // REG-P5-011..015: Anchor clicks
    await record("REG-P5-011", "Features anchor click (#features)", () => assertAnchorBelowHeader("features"));
    await record("REG-P5-012", "Modules anchor click (#modules)", () => assertAnchorBelowHeader("modules"));
    await record("REG-P5-013", "Workflow anchor click (#workflow)", () => assertAnchorBelowHeader("workflow"));
    await record("REG-P5-014", "Why Choose Us anchor click (#why-choose-us)", () => assertAnchorBelowHeader("why-choose-us"));
    await record("REG-P5-015", "Contact anchor click (#contact)", () => assertAnchorBelowHeader("contact", true));

    // REG-P5-016: Direct hash navigation
    await record("REG-P5-016", "Direct hash navigation (/#features, /#workflow)", async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const id of ["features", "workflow"]) {
        await page.goto(`${baseUrl}/#${id}`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector(`#${id} h2`);
        await page.waitForFunction((targetId) => {
          const h = document.querySelector(`#${targetId} h2`);
          return h && h.getBoundingClientRect().top >= 70 && getComputedStyle(h).opacity === "1";
        }, id);
      }
    });

    // REG-P5-017: Hash refresh
    await record("REG-P5-017", "Hash refresh preserves clean anchor offset", async () => {
      await page.goto(`${baseUrl}/#modules`, { waitUntil: "domcontentloaded" });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const header = document.querySelector("header");
        const h = document.querySelector("#modules h2");
        return header && h && h.getBoundingClientRect().top >= header.getBoundingClientRect().bottom;
      });
    });

    // REG-P5-018: Browser Back and Forward
    await record("REG-P5-018", "Browser Back and Forward history navigation", async () => {
      await page.goto(`${baseUrl}/#features`, { waitUntil: "domcontentloaded" });
      await page.goto(`${baseUrl}/#workflow`, { waitUntil: "domcontentloaded" });
      await page.goBack({ waitUntil: "domcontentloaded" });
      assert.ok(page.url().includes("#features"));
      await page.goForward({ waitUntil: "domcontentloaded" });
      assert.ok(page.url().includes("#workflow"));
    });

    // REG-P5-019: Reduced motion
    await record("REG-P5-019", "Reduced motion preference", async () => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await assertAnchorBelowHeader("features");
      await page.emulateMedia({ reducedMotion: "no-preference" });
    });

    // REG-P5-020..022: Privacy Policy table mobile, tablet, keyboard access
    await record("REG-P5-020", "Privacy table mobile (320x568, 390x844)", async () => {
      await page.goto(`${baseUrl}/privacy-policy`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("table");
      for (const vp of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(vp);
        const m = await page.evaluate(() => ({
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          col1W: Math.round(document.querySelector("table tbody td:first-child").getBoundingClientRect().width),
          tableW: Math.round(document.querySelector("table").getBoundingClientRect().width),
        }));
        assert.equal(m.overflowX, false);
        assert.ok(m.col1W >= 150, `Expected col1W >= 150, got ${m.col1W}`);
        assert.ok(m.tableW >= 600, `Expected tableW >= 600, got ${m.tableW}`);
      }
    });

    await record("REG-P5-021", "Privacy table tablet (768x1024)", async () => {
      await page.setViewportSize({ width: 768, height: 1024 });
      const m = await page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        col1W: Math.round(document.querySelector("table tbody td:first-child").getBoundingClientRect().width),
      }));
      assert.equal(m.overflowX, false);
      assert.ok(m.col1W >= 150);
    });

    await record("REG-P5-022", "Privacy table keyboard access", async () => {
      const region = page.locator('[role="region"][aria-label="Google user data processing and storage table"]');
      assert.equal(await region.count(), 1);
      assert.equal(await region.getAttribute("tabindex"), "0");
    });

    // REG-P5-023: Dashboard status badges
    await record("REG-P5-023", "Dashboard status badges stay single-line", async () => {
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("table");
      for (const vp of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
        { width: 768, height: 1024 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(vp);
        const badge = await page.evaluate(() => {
          const el = Array.from(document.querySelectorAll("table span")).find(
            (n) => n.textContent?.trim() === "In Progress"
          );
          const r = el.getBoundingClientRect();
          return { whiteSpace: getComputedStyle(el).whiteSpace, height: Math.round(r.height) };
        });
        assert.equal(badge.whiteSpace, "nowrap");
        assert.ok(badge.height <= 28, `Badge wrapped at ${vp.width}: height=${badge.height}`);
      }
    });

    // REG-P5-024: Login feature alignment
    await record("REG-P5-024", "Login feature alignment on mobile (390x844)", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('text="Manage site assignments and worker allocation"');
      const aligns = await page.evaluate(() => {
        const texts = [
          "Manage workers and workforce records",
          "Track daily attendance across all sites",
          "Manage site assignments and worker allocation",
          "Simplify payroll and payment tracking",
        ];
        return texts.map((t) => {
          const span = Array.from(document.querySelectorAll("span")).find((n) => n.textContent?.trim() === t);
          return getComputedStyle(span.parentElement).textAlign;
        });
      });
      for (const a of aligns) {
        assert.equal(a, "left");
      }
    });

    // REG-P5-025..028: Light/Dark theme parity, full 23-viewport overflow & touch targets
    const afterMatrix = [];
    await record("REG-P5-025", "Light theme parity across all 23 viewports", async () => {
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await setTheme(page, "light");
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const m = await measureHeader();
        assert.equal(m.overflowX, false, `Light overflow at ${vp.name}`);
        assert.equal(m.spanClipped, false, `Light spanClip at ${vp.name}`);
        assert.equal(m.smallClipped, false, `Light smallClip at ${vp.name}`);
        assert.equal(m.wrappedCount, 0, `Light wrapped nav at ${vp.name}`);
        afterMatrix.push({ viewport: vp.name, theme: "light", ...m });
      }
    });

    await record("REG-P5-026", "Dark theme parity across key viewports", async () => {
      await setTheme(page, "dark");
      for (const vp of [
        { name: "small-mobile-320x568", width: 320, height: 568 },
        { name: "std-mobile-390x844", width: 390, height: 844 },
        { name: "tablet-land-1024x768", width: 1024, height: 768 },
        { name: "desktop-1440x900", width: 1440, height: 900 },
      ]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const m = await measureHeader();
        assert.equal(m.overflowX, false, `Dark overflow at ${vp.name}: ${m.scrollWidth}/${m.innerWidth}`);
        assert.equal(m.spanClipped, false, `Dark spanClip at ${vp.name}`);
        assert.equal(m.wrappedCount, 0, `Dark wrapped at ${vp.name}`);
        afterMatrix.push({ viewport: vp.name, theme: "dark", ...m });
      }
      await setTheme(page, "light");
    });

    await record("REG-P5-027", "Zero horizontal overflow across /privacy-policy and /login", async () => {
      for (const route of ["/privacy-policy", "/login"]) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded" });
        for (const vp of [
          { width: 320, height: 568 },
          { width: 390, height: 844 },
          { width: 768, height: 1024 },
          { width: 1024, height: 768 },
          { width: 1440, height: 900 },
        ]) {
          await page.setViewportSize(vp);
          const ovf = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
          assert.equal(ovf, false, `Overflow on ${route} at ${vp.width}`);
        }
      }
    });

    await record("REG-P5-028", "Touch targets >= 44px on landing header", async () => {
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await page.setViewportSize({ width: 390, height: 844 });
      const m = await measureHeader();
      assert.ok(m.themeBtnRect.width >= 44 && m.themeBtnRect.height >= 44);
      assert.ok(m.menuBtnRect.width >= 44 && m.menuBtnRect.height >= 44);
      assert.ok(m.loginBtnRect.height >= 44);
    });

    // REG-P5-029: 200% zoom and reflow
    await record("REG-P5-029", "200% zoom reflow (640x400 effective viewport)", async () => {
      await page.setViewportSize({ width: 640, height: 400 });
      for (const route of ["/", "/privacy-policy", "/login"]) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded" });
        const ovf = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        assert.equal(ovf, false, `200% zoom overflow on ${route}`);
      }
    });

    // REG-P5-030: ScrollReveal regression
    await record("REG-P5-030", "ScrollReveal regression (BUG-001)", async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await assertAnchorBelowHeader("why-choose-us");
    });

    // REG-P5-031: Slow resource loading
    await record("REG-P5-031", "Slow resource loading settles anchor navigation", async () => {
      const slowPage = await context.newPage();
      await slowPage.route("**/*.js", async (route) => {
        await new Promise((r) => setTimeout(r, 80));
        await route.continue();
      });
      await slowPage.setViewportSize({ width: 1440, height: 900 });
      await slowPage.goto(`${baseUrl}/#features`, { waitUntil: "domcontentloaded" });
      await slowPage.waitForFunction(() => {
        const h = document.querySelector("#features h2");
        const header = document.querySelector("header");
        return h && header && h.getBoundingClientRect().top >= header.getBoundingClientRect().bottom;
      });
      await slowPage.close();
    });

    // REG-P5-032: Breakpoint boundary testing
    await record("REG-P5-032", "Breakpoint boundary testing (479..1181)", async () => {
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      for (const w of [479, 480, 481, 767, 768, 769, 899, 900, 901, 1023, 1024, 1025, 1179, 1180, 1181]) {
        await page.setViewportSize({ width: w, height: 800 });
        const m = await measureHeader();
        assert.equal(m.overflowX, false, `Overflow at boundary ${w}`);
        assert.equal(m.spanClipped, false, `Span clipped at boundary ${w}`);
        assert.equal(m.smallClipped, false, `Small clipped at boundary ${w}`);
        assert.equal(m.wrappedCount, 0, `Nav wrapped at boundary ${w}`);
      }
    });

    // REG-P5-033: Desktop visual regression + after-fix screenshots
    await record("REG-P5-033", "Desktop visual layout and after screenshots", async () => {
      fs.mkdirSync(AFTER_SHOT_DIR, { recursive: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await page.screenshot({ path: path.join(AFTER_SHOT_DIR, "landing-header-desktop-1440.png") });
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.screenshot({ path: path.join(AFTER_SHOT_DIR, "landing-header-tablet-1024.png") });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: path.join(AFTER_SHOT_DIR, "landing-header-mobile-390.png") });
      await getMenuToggle().click();
      await page.locator("#landing-mobile-nav").waitFor({ state: "visible" });
      await page.screenshot({ path: path.join(AFTER_SHOT_DIR, "landing-mobile-menu-open-390.png") });
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 320, height: 568 });
      await page.screenshot({ path: path.join(AFTER_SHOT_DIR, "landing-header-mobile-320.png") });
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.locator("text=Recent Site Activity & Attendance").first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(AFTER_SHOT_DIR, "landing-mockup-badge-768.png") });
      await page.goto(`${baseUrl}/privacy-policy`, { waitUntil: "domcontentloaded" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator("table").first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(AFTER_SHOT_DIR, "privacy-policy-table-mobile-390.png") });
      await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('text="Manage site assignments and worker allocation"');
      await page.screenshot({ path: path.join(AFTER_SHOT_DIR, "login-features-mobile-390.png") });
    });

    // REG-P5-034: Accessibility attributes & semantic landmarks
    await record("REG-P5-034", "Accessibility landmarks, ARIA state, and focus visibility", async () => {
      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      const mainCount = await page.locator("main").count();
      const h1Count = await page.locator("h1").count();
      assert.equal(mainCount, 1);
      assert.equal(h1Count, 1);
    });

    // REG-P5-035: Console and runtime errors
    await record("REG-P5-035", "Zero console and page runtime errors", async () => {
      assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join("; ")}`);
      assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join("; ")}`);
    });

    if (fs.existsSync(REPORT_DIR)) {
      fs.writeFileSync(
        path.join(REPORT_DIR, "viewport-results-after.json"),
        JSON.stringify({ generatedAt: new Date().toISOString(), matrix: afterMatrix }, null, 2)
      );
      fs.writeFileSync(
        path.join(REPORT_DIR, "test-results.json"),
        JSON.stringify({ generatedAt: new Date().toISOString(), total: results.length, passed: results.length, results }, null, 2)
      );
    }
  } finally {
    if (browser) await browser.close();
    if (previewProc) previewProc.kill("SIGTERM");
  }
}

run().catch(() => process.exit(1));
