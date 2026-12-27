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

const REQUIRED_FIELDS = [
  "companyName",
  "fullName",
  "email",
  "mobileNumber",
  "password",
  "confirmPassword",
];

const ALL_VALIDATED_FIELDS = [
  "companyName",
  "fullName",
  "email",
  "mobileNumber",
  "username",
  "password",
  "confirmPassword",
  "pincode",
];

const measureFields = (page, names) =>
  page.evaluate((fieldNames) => {
    return {
      horizontalOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      activeElementName: document.activeElement?.getAttribute("name") || null,
      fields: fieldNames.map((name) => {
        const input = document.querySelector(`input[name="${name}"]`);
        const wrapper = input?.parentElement;
        const errorEl = document.getElementById(`register-${name}-error`);
        const toggle = wrapper?.querySelector('button[aria-label*="password" i]');
        const ir = input?.getBoundingClientRect();
        const er = errorEl?.getBoundingClientRect();
        const tr = toggle?.getBoundingClientRect();
        const overlapWithToggle = Boolean(
          er &&
            tr &&
            !(
              er.right <= tr.left ||
              er.left >= tr.right ||
              er.bottom <= tr.top ||
              er.top >= tr.bottom
            )
        );
        return {
          name,
          width: ir ? Math.round(ir.width) : 0,
          bottom: ir ? Math.round(ir.bottom) : 0,
          value: input?.value ?? "",
          hasError: Boolean(errorEl),
          errorText: errorEl?.innerText?.trim() || null,
          errorTop: er ? Math.round(er.top) : null,
          insideWrapper: Boolean(
            wrapper && errorEl && wrapper.contains(errorEl) && name !== "pincode"
          ),
          overlapWithToggle,
          ariaInvalid: input?.getAttribute("aria-invalid"),
          ariaDescribedBy: input?.getAttribute("aria-describedby"),
        };
      }),
    };
  }, names);

const setupMocks = async (page, handler) => {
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
};

const openRegister = async (page, baseUrl) => {
  await page.goto(`${baseUrl}/register`, { waitUntil: "networkidle" });
  await page.locator('input[name="companyName"]').waitFor({ state: "visible" });
};

const fillValidRequired = async (page, overrides = {}) => {
  const values = {
    companyName: "Sharma Construction Services",
    fullName: "Rahul Sharma",
    email: "rahul.qa@example.com",
    mobileNumber: "9876543210",
    username: "",
    password: "Strong@123",
    confirmPassword: "Strong@123",
    pincode: "",
    ...overrides,
  };
  for (const [name, value] of Object.entries(values)) {
    await page.locator(`input[name="${name}"]`).fill(value);
  }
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

    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    let registerRequests = [];
    let mockMode = "success";

    await setupMocks(page, async (route) => {
      const url = route.request().url();
      if (!url.includes("/auth/register")) return false;
      registerRequests.push({
        method: route.request().method(),
        body: route.request().postDataJSON(),
      });

      if (mockMode === "validation_error") {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message: "Validation Failed",
            errors: {
              companyName: "Company name must contain at least 2 characters.",
              username:
                "Username can only contain letters, numbers, dots and underscores (3-30 characters).",
            },
          }),
        });
        return true;
      }

      if (mockMode === "technical_error") {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message:
              "MongoServerError: E11000 duplicate key at /app/backend/src/models/User.js:42:10",
            errors: {
              email:
                "CastError: ObjectId failed at /home/node/app/server.js:18:4",
            },
          }),
        });
        return true;
      }

      if (mockMode === "server_500") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message:
              "Internal Server Error: mongodb+srv://user:pass@cluster.mongodb.net stack trace at /var/app/index.js:9:2",
          }),
        });
        return true;
      }

      if (mockMode === "delayed_success") {
        await new Promise((r) => setTimeout(r, 400));
      }

      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            user: { id: "mock-user", email: "rahul.qa@example.com", role: "TENANT_ADMIN" },
            accessToken: "mock-access-token",
          },
        }),
      });
      return true;
    });

    // REG-P2-001, REG-P2-002, REG-P2-010, REG-P2-011, REG-P2-015, REG-P2-019
    await openRegister(page, baseUrl);
    const beforeEmpty = await measureFields(page, ALL_VALIDATED_FIELDS);
    const formNoValidate = await page
      .locator("form")
      .evaluate((el) => el.hasAttribute("novalidate"));
    assert.equal(formNoValidate, true, "REG-P2-002: RegisterForm must set noValidate");
    passed.push("REG-P2-002");

    registerRequests = [];
    await page.getByRole("button", { name: "Start Free Trial" }).click();
    await page.locator("#register-companyName-error").waitFor({ state: "visible" });

    const afterEmpty = await measureFields(page, ALL_VALIDATED_FIELDS);
    assert.equal(registerRequests.length, 0, "REG-P2-011: Invalid submit sent API request");
    passed.push("REG-P2-011");

    for (const reqField of REQUIRED_FIELDS) {
      const f = afterEmpty.fields.find((x) => x.name === reqField);
      assert.equal(f.hasError, true, `REG-P2-001: Missing inline error for ${reqField}`);
      assert.equal(f.ariaInvalid, "true", `REG-P2-019: aria-invalid for ${reqField}`);
      assert.ok(
        f.ariaDescribedBy?.includes(`register-${reqField}-error`),
        `REG-P2-019: aria-describedby for ${reqField}`
      );
    }
    for (const optField of ["username", "pincode"]) {
      const f = afterEmpty.fields.find((x) => x.name === optField);
      assert.equal(f.hasError, false, `REG-P2-001: Empty optional ${optField} should not error`);
    }
    passed.push("REG-P2-001");

    assert.equal(
      afterEmpty.activeElementName,
      "companyName",
      "REG-P2-010: First invalid field should receive focus"
    );
    passed.push("REG-P2-010");

    // REG-P2-003, REG-P2-004, REG-P2-005, REG-P2-006, REG-P2-007, REG-P2-008, REG-P2-015
    await openRegister(page, baseUrl);
    await fillValidRequired(page, {
      companyName: "   ",
      fullName: "A",
      email: "not-an-email",
      mobileNumber: "1234567890",
      username: "ab",
      password: "abcdefgh",
      confirmPassword: "Different@123",
      pincode: "12345",
    });
    await page.getByRole("button", { name: "Start Free Trial" }).click();
    await page.locator("#register-password-error").waitFor({ state: "visible" });

    const invalidAll = await measureFields(page, ALL_VALIDATED_FIELDS);
    const byName = Object.fromEntries(invalidAll.fields.map((f) => [f.name, f]));

    assert.equal(
      byName.companyName.errorText,
      "Company name must contain at least 2 characters.",
      "REG-P2-003"
    );
    passed.push("REG-P2-003");

    assert.equal(
      byName.username.errorText,
      "Username can only contain letters, numbers, dots and underscores (3-30 characters).",
      "REG-P2-004"
    );
    passed.push("REG-P2-004");

    assert.equal(
      byName.email.errorText,
      "Please enter a valid email address.",
      "REG-P2-005"
    );
    passed.push("REG-P2-005");

    assert.equal(
      byName.mobileNumber.errorText,
      "Please enter a valid 10-digit Indian mobile number.",
      "REG-P2-006"
    );
    passed.push("REG-P2-006");

    assert.match(
      byName.password.errorText,
      /uppercase, lowercase, number and special character/i,
      "REG-P2-007"
    );
    // Also verify <8 and >20 password messages
    await page.locator('input[name="password"]').fill("1234567");
    assert.equal(
      await page.locator("#register-password-error").innerText(),
      "Password must be at least 8 characters."
    );
    await page.locator('input[name="password"]').fill("Abcdef1!abcdefghij123");
    assert.equal(
      await page.locator("#register-password-error").innerText(),
      "Password cannot exceed 20 characters."
    );
    passed.push("REG-P2-007");

    assert.equal(
      byName.confirmPassword.errorText,
      "Passwords do not match.",
      "REG-P2-008"
    );
    passed.push("REG-P2-008");

    // REG-P2-015: Layout invariants across all 8 fields
    assert.equal(invalidAll.horizontalOverflow, false);
    for (let i = 0; i < ALL_VALIDATED_FIELDS.length; i += 1) {
      const pre = beforeEmpty.fields[i];
      const post = invalidAll.fields[i];
      assert.equal(post.width, pre.width, `Width changed for ${post.name}`);
      assert.equal(post.insideWrapper, false, `Error inside InputWrapper for ${post.name}`);
      assert.ok(post.errorTop >= post.bottom - 1, `Error not below input for ${post.name}`);
      assert.equal(post.overlapWithToggle, false, `Error overlapped toggle for ${post.name}`);
    }
    passed.push("REG-P2-015");

    // REG-P2-009 & REG-P2-019: Correct one invalid field, verify unrelated errors stay intact
    await page.locator('input[name="fullName"]').fill("रमेश कुमार 🏗️");
    const afterFixFullName = await measureFields(page, ALL_VALIDATED_FIELDS);
    const byNameAfterFix = Object.fromEntries(
      afterFixFullName.fields.map((f) => [f.name, f])
    );
    assert.equal(byNameAfterFix.fullName.hasError, false);
    assert.equal(byNameAfterFix.fullName.ariaInvalid, "false");
    assert.equal(byNameAfterFix.fullName.ariaDescribedBy, null);
    assert.equal(byNameAfterFix.companyName.hasError, true);
    assert.equal(byNameAfterFix.email.hasError, true);
    assert.equal(byNameAfterFix.mobileNumber.hasError, true);
    passed.push("REG-P2-009");
    passed.push("REG-P2-019");

    // REG-P2-016: Password visibility toggles
    const toggles = page.locator('form button[aria-label*="password" i]');
    assert.equal(await toggles.count(), 2);
    await toggles.nth(0).click();
    await toggles.nth(1).click();
    assert.equal(await page.locator('input[name="password"]').getAttribute("type"), "text");
    assert.equal(await page.locator('input[name="confirmPassword"]').getAttribute("type"), "text");
    await toggles.nth(0).click();
    assert.equal(await page.locator('input[name="password"]').getAttribute("type"), "password");
    passed.push("REG-P2-016");

    // REG-P2-017: Keyboard Enter submission triggers custom validation and focuses first invalid field
    await openRegister(page, baseUrl);
    await fillValidRequired(page, { fullName: "A" });
    await page.locator('input[name="pincode"]').focus();
    await page.keyboard.press("Enter");
    await page.locator("#register-fullName-error").waitFor({ state: "visible" });
    const afterEnter = await measureFields(page, ALL_VALIDATED_FIELDS);
    assert.equal(afterEnter.activeElementName, "fullName");
    passed.push("REG-P2-017");

    // REG-P2-018: Optional fields valid vs invalid vs empty
    await openRegister(page, baseUrl);
    await fillValidRequired(page, { username: "   ", pincode: "abc123" });
    await page.getByRole("button", { name: "Start Free Trial" }).click();
    await page.locator("#register-username-error").waitFor({ state: "visible" });
    assert.equal(
      await page.locator("#register-pincode-error").innerText(),
      "Pincode must be a 6-digit number."
    );
    await page.locator('input[name="username"]').fill("rahul.qa_99");
    await page.locator('input[name="address"]').fill("42 MG Road");
    await page.locator('input[name="city"]').fill("Noida");
    await page.locator('input[name="state"]').fill("Uttar Pradesh");
    await page.locator('input[name="pincode"]').fill("201301");
    assert.equal(await page.locator("#register-username-error").count(), 0);
    assert.equal(await page.locator("#register-pincode-error").count(), 0);
    passed.push("REG-P2-018");

    // REG-P2-013: Backend validation error handling
    mockMode = "validation_error";
    registerRequests = [];
    await openRegister(page, baseUrl);
    await fillValidRequired(page, { username: "rahul_99" });
    await page.getByRole("button", { name: "Start Free Trial" }).click();
    await page.locator("#register-companyName-error").waitFor({ state: "visible" });
    assert.equal(
      await page.locator("#register-companyName-error").innerText(),
      "Company name must contain at least 2 characters."
    );
    assert.equal(
      await page.locator("#register-username-error").innerText(),
      "Username can only contain letters, numbers, dots and underscores (3-30 characters)."
    );
    passed.push("REG-P2-013");

    // REG-P2-014: Technical error sanitization (400 technical + 500 stack trace)
    mockMode = "technical_error";
    await openRegister(page, baseUrl);
    await fillValidRequired(page);
    await page.getByRole("button", { name: "Start Free Trial" }).click();
    await page.locator("#register-email-error").waitFor({ state: "visible" });
    const domAfterTech = await page.locator("body").innerText();
    for (const leaked of ["MongoServerError", "E11000", "CastError", "ObjectId", "/app/backend", "/home/node"]) {
      assert.equal(domAfterTech.includes(leaked), false, `Leaked technical term: ${leaked}`);
    }

    mockMode = "server_500";
    await openRegister(page, baseUrl);
    await fillValidRequired(page);
    await page.getByRole("button", { name: "Start Free Trial" }).click();
    await page.getByText("Registration could not be completed. Please try again.").waitFor({ state: "visible" });
    const domAfter500 = await page.locator("body").innerText();
    for (const leaked of ["mongodb+srv", "stack trace", "/var/app"]) {
      assert.equal(domAfter500.includes(leaked), false, `Leaked technical term on 500: ${leaked}`);
    }
    passed.push("REG-P2-014");

    // REG-P2-020: Rapid double submission sends only 1 request and disables submit button
    mockMode = "delayed_success";
    registerRequests = [];
    await openRegister(page, baseUrl);
    await fillValidRequired(page);
    const submitBtn = page.locator('button[type="submit"]');
    await submitBtn.click();
    assert.equal(await submitBtn.isDisabled(), true, "REG-P2-020: Submit button should disable while loading");
    await submitBtn.evaluate((btn) => {
      btn.click();
      btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await page.waitForURL("**/onboarding/payment**", { timeout: 10000 });
    assert.equal(registerRequests.length, 1, "REG-P2-020: Rapid double submit sent >1 request");
    passed.push("REG-P2-020");

    // REG-P2-012: Valid submission with Unicode/copy-paste spaces sends 1 trimmed request & preserves password
    mockMode = "success";
    registerRequests = [];
    await openRegister(page, baseUrl);
    await fillValidRequired(page, {
      companyName: "  शर्मा कंस्ट्रक्शन 🏗️  ",
      fullName: "  रमेश कुमार  ",
      email: "  ramesh.qa@example.com  ",
      mobileNumber: " 9876543210 ",
      password: " Strong@123 ",
      confirmPassword: " Strong@123 ",
    });
    await page.getByRole("button", { name: "Start Free Trial" }).click();
    await page.waitForURL("**/onboarding/payment**", { timeout: 10000 });
    assert.equal(registerRequests.length, 1);
    assert.equal(registerRequests[0].body.companyName, "शर्मा कंस्ट्रक्शन 🏗️");
    assert.equal(registerRequests[0].body.fullName, "रमेश कुमार");
    assert.equal(registerRequests[0].body.email, "ramesh.qa@example.com");
    assert.equal(registerRequests[0].body.mobileNumber, "9876543210");
    assert.equal(registerRequests[0].body.password, " Strong@123 ");
    passed.push("REG-P2-012");

    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join("; ")}`);

    console.log(`PASS: All ${passed.length} Phase 2 regression tests passed (${passed.sort().join(", ")})`);
    await context.close();
  } finally {
    if (browser) await browser.close();
    previewProc.kill("SIGTERM");
  }
};

run().catch((err) => {
  console.error("Phase 2 registration validation tests failed:", err);
  process.exit(1);
});
