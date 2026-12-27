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
      // Wait until preview server responds
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
};

const getLandingSectionStates = (page, ids) =>
  page.evaluate((sectionIds) => {
    return sectionIds.map((id) => {
      const section = document.getElementById(id);
      if (!section) return { id, exists: false };

      const elements = [section, ...Array.from(section.querySelectorAll("h2, h3, p"))];
      const minEffectiveOpacity = elements.reduce((min, el) => {
        let cur = el;
        let opacity = 1;
        while (cur && cur !== document.body) {
          opacity *= parseFloat(getComputedStyle(cur).opacity || "1");
          cur = cur.parentElement;
        }
        return Math.min(min, opacity);
      }, 1);

      return {
        id,
        exists: true,
        sectionOpacity: parseFloat(getComputedStyle(section).opacity),
        minEffectiveOpacity: Number(minEffectiveOpacity.toFixed(3)),
      };
    });
  }, ids);

const waitUntilSectionsVisible = async (page, ids, timeoutMs = 4000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const states = await getLandingSectionStates(page, ids);
    if (states.every((s) => s.exists && s.sectionOpacity === 1 && s.minEffectiveOpacity === 1)) {
      return states;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  const finalStates = await getLandingSectionStates(page, ids);
  assert.fail(`Sections remained hidden: ${JSON.stringify(finalStates)}`);
};

const measureRegistrationFields = (page, fieldNames) =>
  page.evaluate((names) => {
    return {
      horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      fields: names.map((name) => {
        const input = document.querySelector(`input[name="${name}"]`);
        const wrapper = input?.parentElement;
        const errorEl = document.getElementById(`register-${name}-error`);
        const toggle = wrapper?.querySelector('button[aria-label*="password" i]');
        const inputRect = input?.getBoundingClientRect();
        const errorRect = errorEl?.getBoundingClientRect();
        const toggleRect = toggle?.getBoundingClientRect();

        const overlapWithToggle = Boolean(
          errorRect &&
            toggleRect &&
            !(
              errorRect.right <= toggleRect.left ||
              errorRect.left >= toggleRect.right ||
              errorRect.bottom <= toggleRect.top ||
              errorRect.top >= toggleRect.bottom
            )
        );

        return {
          name,
          inputWidth: inputRect ? Math.round(inputRect.width) : 0,
          inputBottom: inputRect ? Math.round(inputRect.bottom) : 0,
          hasError: Boolean(errorEl),
          errorTop: errorRect ? Math.round(errorRect.top) : null,
          insideInputWrapper: Boolean(wrapper && errorEl && wrapper.contains(errorEl) && name !== "pincode"),
          overlapWithToggle,
          ariaInvalid: input?.getAttribute("aria-invalid"),
          ariaDescribedBy: input?.getAttribute("aria-describedby"),
        };
      }),
    };
  }, fieldNames);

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

    const sectionIds = ["features", "modules", "workflow", "why-choose-us", "contact"];
    const validatedFields = [
      "companyName",
      "fullName",
      "email",
      "mobileNumber",
      "username",
      "password",
      "confirmPassword",
      "pincode",
    ];

    for (const vp of [
      { name: "mobile-390", width: 390, height: 844, isMobile: true, hasTouch: true },
      { name: "mobile-320", width: 320, height: 568, isMobile: true, hasTouch: true },
      { name: "desktop-1440", width: 1440, height: 900, isMobile: false, hasTouch: false },
    ]) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.isMobile,
        hasTouch: vp.hasTouch,
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      // Mock external Google GSI & backend APIs so tests remain deterministic offline
      await page.route("https://accounts.google.com/gsi/client*", (route) =>
        route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
      );
      await page.route("**/api/v1/**", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: {} }) })
      );

      // BUG-001: Step-scroll + fast-jump + return to #features
      await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await waitUntilSectionsVisible(page, sectionIds);
      await page.evaluate(() => document.getElementById("features")?.scrollIntoView());
      await waitUntilSectionsVisible(page, sectionIds);

      const landingOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      assert.equal(landingOverflow, false, `Unexpected landing overflow on ${vp.name}`);

      // Direct anchor navigation to /#workflow
      await page.goto(`${baseUrl}/#workflow`, { waitUntil: "networkidle" });
      await waitUntilSectionsVisible(page, ["features", "modules", "workflow"]);
      const anchorScrollY = await page.evaluate(() => window.scrollY);
      assert.ok(anchorScrollY > 0, `Expected direct /#workflow navigation to scroll on ${vp.name}`);

      // BUG-013: Registration validation error layout & password toggle
      await page.goto(`${baseUrl}/register`, { waitUntil: "networkidle" });
      await page.locator('input[name="companyName"]').waitFor({ state: "visible" });

      const before = await measureRegistrationFields(page, validatedFields);
      assert.equal(before.horizontalOverflow, false, `Unexpected initial register overflow on ${vp.name}`);

      await page.locator('input[name="companyName"]').fill("   ");
      await page.locator('input[name="fullName"]').fill("A");
      await page.locator('input[name="email"]').fill("invalid@domain");
      await page.locator('input[name="mobileNumber"]').fill("1234567890");
      await page.locator('input[name="username"]').fill("ab");
      await page.locator('input[name="password"]').fill("1234567");
      await page.locator('input[name="confirmPassword"]').fill("7654321");
      await page.locator('input[name="pincode"]').fill("12345");
      await page.getByRole("button", { name: "Start Free Trial" }).click();

      await page.locator("#register-password-error").waitFor({ state: "visible" });
      const after = await measureRegistrationFields(page, validatedFields);
      assert.equal(after.horizontalOverflow, false, `Unexpected register error overflow on ${vp.name}`);

      for (let i = 0; i < validatedFields.length; i += 1) {
        const pre = before.fields[i];
        const post = after.fields[i];
        assert.equal(post.hasError, true, `${post.name} error missing on ${vp.name}`);
        assert.equal(post.inputWidth, pre.inputWidth, `${post.name} width shrank on ${vp.name}`);
        assert.equal(post.insideInputWrapper, false, `${post.name} error rendered inside InputWrapper on ${vp.name}`);
        assert.ok(post.errorTop >= post.inputBottom - 1, `${post.name} error not below input on ${vp.name}`);
        assert.equal(post.overlapWithToggle, false, `${post.name} error overlapped password toggle on ${vp.name}`);
        assert.equal(post.ariaInvalid, "true", `${post.name} missing aria-invalid on ${vp.name}`);
        assert.ok(
          post.ariaDescribedBy?.includes(`register-${post.name}-error`),
          `${post.name} missing aria-describedby on ${vp.name}`
        );
      }

      // Password visibility toggles + clearing error
      const toggles = page.locator('form button[aria-label*="password" i]');
      assert.equal(await toggles.count(), 2);
      await toggles.nth(0).click();
      await toggles.nth(1).click();
      assert.equal(await page.locator('input[name="password"]').getAttribute("type"), "text");
      assert.equal(await page.locator('input[name="confirmPassword"]').getAttribute("type"), "text");
      await toggles.nth(0).click();
      assert.equal(await page.locator('input[name="password"]').getAttribute("type"), "password");

      await page.locator('input[name="fullName"]').fill("Ramesh Kumar");
      assert.equal(await page.locator("#register-fullName-error").count(), 0);

      assert.equal(pageErrors.length, 0, `Unexpected page errors on ${vp.name}: ${pageErrors.join("; ")}`);
      await context.close();
    }

    // Reduced-motion immediate landing visibility
    const rmCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
    await waitUntilSectionsVisible(rmPage, sectionIds, 1000);
    await rmCtx.close();

    console.log("PASS: Phase 1 UI blocker regression checks (BUG-001 & BUG-013) passed across mobile and desktop!");
  } finally {
    if (browser) await browser.close();
    previewProc.kill("SIGTERM");
  }
};

run().catch((err) => {
  console.error("Phase 1 UI blockers regression failed:", err);
  process.exit(1);
});
