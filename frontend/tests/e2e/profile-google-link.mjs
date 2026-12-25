import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { chromium } from "playwright";

const MOCK_ACCESS_TOKEN = "mock-jwt-access-token-12345";
const MOCK_REFRESH_TOKEN = "mock-jwt-refresh-token-67890";
const MOCK_GOOGLE_CREDENTIAL = "mock-google-id-token-super-secret-xyz";
const MOCK_PASSWORD = "CurrentPassword@123";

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
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
};

const createBaseUser = (overrides = {}) => ({
  _id: "65f000000000000000000001",
  fullName: "Aarav Contractor",
  email: "aarav@builders.test",
  mobileNumber: "9876543210",
  username: "aarav_admin",
  employeeId: "EMP-101",
  department: "Operations",
  role: {
    _id: "65f000000000000000000002",
    code: "TENANT_ADMIN",
    name: "Tenant Admin",
    status: "ACTIVE",
  },
  tenant: "65f000000000000000000003",
  status: "ACTIVE",
  isActive: true,
  isEmailVerified: false,
  googleLinked: false,
  ...overrides,
});

const MOCK_GSI_SCRIPT = `
window.google = {
  accounts: {
    id: {
      initialize(config) {
        window.__googleInitConfig = config;
      },
      renderButton(container) {
        if (!container) return;
        container.innerHTML = "";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = "Continue with Google";
        btn.setAttribute("data-testid", "mock-google-signin-btn");
        btn.style.padding = "10px 16px";
        btn.style.cursor = "pointer";
        btn.addEventListener("click", () => {
          if (window.__mockGoogleError) {
            window.__googleInitConfig?.callback?.({});
            return;
          }
          window.__googleInitConfig?.callback?.({
            credential: window.__mockGoogleCredential || "${MOCK_GOOGLE_CREDENTIAL}",
            clientId: "mock-client-id",
            select_by: "btn",
          });
        });
        container.appendChild(btn);
      },
      prompt() {},
    },
  },
};
`;

const setupMockContext = async (browser, options = {}) => {
  const {
    initialUser = createBaseUser(),
    linkHandler,
    updateProfileHandler,
    changePasswordHandler,
    theme = "dark",
    viewport = { width: 1280, height: 800 },
  } = options;

  const context = await browser.newContext({ viewport });
  await context.addInitScript(
    ({ user, accessToken, refreshToken, initialTheme }) => {
      localStorage.setItem("token", accessToken);
      localStorage.setItem("accessToken", accessToken);
      localStorage.setItem("refreshToken", refreshToken);
      localStorage.setItem("user", JSON.stringify(user));
      localStorage.setItem("theme", initialTheme);
    },
    {
      user: initialUser,
      accessToken: MOCK_ACCESS_TOKEN,
      refreshToken: MOCK_REFRESH_TOKEN,
      initialTheme: theme,
    }
  );

  const page = await context.newPage();
  const state = {
    currentUser: { ...initialUser },
    profileFetchCount: 0,
    linkRequests: [],
    updateRequests: [],
    changePasswordRequests: [],
    consoleLogs: [],
    pageErrors: [],
  };

  page.on("console", (msg) => {
    state.consoleLogs.push(msg.text());
  });
  page.on("pageerror", (err) => {
    state.pageErrors.push(err.message);
  });

  await page.route("https://accounts.google.com/gsi/client*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: MOCK_GSI_SCRIPT,
    });
  });

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();

    if (pathname.endsWith("/subscriptions/current") && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            status: "ACTIVE",
            endDate: new Date(Date.now() + 30 * 86400000).toISOString(),
          },
        }),
      });
    }

    if (pathname.includes("/notifications") && method === "GET") {
      const body = pathname.endsWith("/unread-count")
        ? { success: true, data: { count: 0, unreadCount: 0 } }
        : { success: true, data: { notifications: [], total: 0 } };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    }

    if (pathname.endsWith("/auth/profile") && method === "GET") {
      state.profileFetchCount += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          statusCode: 200,
          message: "Profile fetched successfully.",
          data: state.currentUser,
        }),
      });
    }

    if (pathname.endsWith("/auth/profile") && method === "PUT") {
      const body = req.postDataJSON();
      state.updateRequests.push(body);
      if (updateProfileHandler) {
        return updateProfileHandler(route, body, state);
      }
      state.currentUser = { ...state.currentUser, ...body };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          statusCode: 200,
          message: "Profile updated successfully.",
          data: state.currentUser,
        }),
      });
    }

    if (pathname.endsWith("/auth/change-password") && method === "POST") {
      const body = req.postDataJSON();
      state.changePasswordRequests.push(body);
      if (changePasswordHandler) {
        return changePasswordHandler(route, body, state);
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          statusCode: 200,
          message: "Password changed successfully.",
          data: null,
        }),
      });
    }

    if (pathname.endsWith("/auth/google/link") && method === "POST") {
      const body = req.postDataJSON();
      const authHeader = req.headers()["authorization"] || "";
      state.linkRequests.push({ body, authHeader });

      if (linkHandler) {
        return linkHandler(route, body, state);
      }

      state.currentUser = {
        ...state.currentUser,
        googleLinked: true,
        isEmailVerified: true,
      };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          statusCode: 200,
          message: "Google account linked successfully.",
          data: { googleLinked: true },
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: {} }),
    });
  });

  return { context, page, state };
};

const openModalAndPrepareLink = async (page, password = MOCK_PASSWORD) => {
  await page.getByRole("button", { name: "Link Google Account" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible" });
  await dialog.getByTestId("mock-google-signin-btn").click();
  await dialog.getByText("Google verification received").waitFor({ state: "visible" });
  await dialog.locator('input[name="currentPassword"]').fill(password);
  return dialog;
};

const assertNoSensitiveLeakage = async (page, state) => {
  const storageSnapshot = await page.evaluate(() => ({
    local: JSON.stringify(localStorage),
    session: JSON.stringify(sessionStorage),
    href: window.location.href,
    bodyText: document.body.innerText,
  }));

  const sensitiveStrings = [
    MOCK_GOOGLE_CREDENTIAL,
    MOCK_PASSWORD,
    "refreshTokenHash",
    "passwordResetTokenHash",
    "secret-google-sub",
  ];

  for (const secret of sensitiveStrings) {
    assert.ok(
      !storageSnapshot.local.includes(secret),
      `Sensitive string "${secret}" leaked in localStorage`
    );
    assert.ok(
      !storageSnapshot.session.includes(secret),
      `Sensitive string "${secret}" leaked in sessionStorage`
    );
    assert.ok(
      !storageSnapshot.href.includes(secret),
      `Sensitive string "${secret}" leaked in URL`
    );
    assert.ok(
      !storageSnapshot.bodyText.includes(secret),
      `Sensitive string "${secret}" leaked in DOM text`
    );
    for (const log of state.consoleLogs) {
      assert.ok(
        !log.includes(secret),
        `Sensitive string "${secret}" leaked in console output`
      );
    }
  }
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

    const tests = [
      {
        name: "1. Unlinked account display (light + mobile responsive)",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser, {
            theme: "light",
            viewport: { width: 375, height: 812 },
          });
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          await page.getByText("Connected Accounts").waitFor({ state: "visible" });
          assert.equal(await page.getByText("Google Account", { exact: true }).isVisible(), true);
          assert.equal(await page.getByTestId("google-status-indicator").innerText(), "Not connected");
          assert.equal(await page.getByRole("button", { name: "Link Google Account" }).isVisible(), true);
          assert.equal(await page.getByRole("button", { name: /unlink/i }).count(), 0);
          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "2. Already-linked account display (dark theme)",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser, {
            initialUser: createBaseUser({ googleLinked: true }),
            theme: "dark",
          });
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          await page.getByText("Google Connected").waitFor({ state: "visible" });
          assert.equal(await page.getByTestId("google-status-indicator").innerText(), "Verified");
          assert.equal(await page.getByRole("button", { name: "Link Google Account" }).count(), 0);
          assert.equal(await page.getByRole("button", { name: /unlink/i }).count(), 0);
          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "3. Successful linking, password toggle, profile refresh & session preservation",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser);
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          assert.equal(state.profileFetchCount, 1);

          await page.getByRole("button", { name: "Link Google Account" }).click();
          const dialog = page.getByRole("dialog");
          await dialog.waitFor({ state: "visible" });

          const noticeText = await dialog.innerText();
          assert.ok(noticeText.includes("must match your registered account email"));
          assert.ok(noticeText.includes("aarav@builders.test"));

          const confirmBtn = dialog.getByRole("button", { name: "Confirm Linking" });
          assert.equal(await confirmBtn.isDisabled(), true);

          await dialog.getByTestId("mock-google-signin-btn").click();
          await dialog.getByText("Google verification received").waitFor({ state: "visible" });
          // Never auto-links on Google sign-in alone
          assert.equal(state.linkRequests.length, 0);
          assert.equal(await confirmBtn.isDisabled(), true);

          const pwInput = dialog.locator('input[name="currentPassword"]');
          await pwInput.fill(MOCK_PASSWORD);
          assert.equal(await pwInput.getAttribute("type"), "password");
          await dialog.getByRole("button", { name: "Show password" }).click();
          assert.equal(await pwInput.getAttribute("type"), "text");
          await dialog.getByRole("button", { name: "Hide password" }).click();
          assert.equal(await pwInput.getAttribute("type"), "password");

          assert.equal(await confirmBtn.isDisabled(), false);
          await confirmBtn.click();

          await page.getByText("Google account linked successfully.").waitFor({ state: "visible" });
          await dialog.waitFor({ state: "hidden" });
          await page.getByText("Google Connected").waitFor({ state: "visible" });
          assert.equal(await page.getByTestId("google-status-indicator").innerText(), "Verified");
          assert.equal(await page.getByRole("button", { name: "Link Google Account" }).count(), 0);

          // Verified request payload & Authorization header
          assert.equal(state.linkRequests.length, 1);
          assert.equal(state.linkRequests[0].authHeader, `Bearer ${MOCK_ACCESS_TOKEN}`);
          assert.deepEqual(state.linkRequests[0].body, {
            credential: MOCK_GOOGLE_CREDENTIAL,
            currentPassword: MOCK_PASSWORD,
          });
          // Profile refreshed after linking
          assert.equal(state.profileFetchCount, 2);

          // Existing JWT session preserved
          const tokens = await page.evaluate(() => ({
            token: localStorage.getItem("token"),
            refreshToken: localStorage.getItem("refreshToken"),
            path: window.location.pathname,
          }));
          assert.equal(tokens.token, MOCK_ACCESS_TOKEN);
          assert.equal(tokens.refreshToken, MOCK_REFRESH_TOKEN);
          assert.equal(tokens.path, "/profile");

          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "4. Incorrect password (401) preserves session and shows error",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser, {
            linkHandler: (route) =>
              route.fulfill({
                status: 401,
                contentType: "application/json",
                body: JSON.stringify({
                  success: false,
                  statusCode: 401,
                  message: "Current password is incorrect.",
                }),
              }),
          });
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          const dialog = await openModalAndPrepareLink(page);
          await dialog.getByRole("button", { name: "Confirm Linking" }).click();

          await dialog.getByRole("alert").waitFor({ state: "visible" });
          assert.ok((await dialog.getByRole("alert").innerText()).includes("Current password is incorrect."));
          assert.equal(await page.evaluate(() => localStorage.getItem("token")), MOCK_ACCESS_TOKEN);
          assert.equal(await page.evaluate(() => window.location.pathname), "/profile");

          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "5. Google email mismatch (403) displays mismatch feedback and resets Google verification",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser, {
            linkHandler: (route) =>
              route.fulfill({
                status: 403,
                contentType: "application/json",
                body: JSON.stringify({
                  success: false,
                  statusCode: 403,
                  message: "The Google account email must match your current account email.",
                }),
              }),
          });
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          const dialog = await openModalAndPrepareLink(page);
          await dialog.getByRole("button", { name: "Confirm Linking" }).click();

          await dialog.getByRole("alert").waitFor({ state: "visible" });
          assert.ok(
            (await dialog.getByRole("alert").innerText()).includes(
              "The Google account email must match your current account email."
            )
          );
          // Google button re-appears so user can pick matching account
          await dialog.getByTestId("mock-google-signin-btn").waitFor({ state: "visible" });
          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "6. Duplicate account linking & state-change conflict (409) show actual backend messages",
        fn: async () => {
          let callNum = 0;
          const { context, page, state } = await setupMockContext(browser, {
            linkHandler: (route) => {
              callNum += 1;
              const message =
                callNum === 1
                  ? "This Google account is already linked to another user."
                  : "Your account details changed during verification. Please sign in again and retry linking your Google account.";
              return route.fulfill({
                status: 409,
                contentType: "application/json",
                body: JSON.stringify({ success: false, statusCode: 409, message }),
              });
            },
          });
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          const dialog = await openModalAndPrepareLink(page);
          await dialog.getByRole("button", { name: "Confirm Linking" }).click();

          await dialog.getByRole("alert").waitFor({ state: "visible" });
          assert.equal(
            await dialog.getByRole("alert").innerText(),
            "This Google account is already linked to another user."
          );

          await dialog.getByTestId("mock-google-signin-btn").click();
          await dialog.getByRole("button", { name: "Confirm Linking" }).click();
          assert.equal(
            await dialog.getByRole("alert").innerText(),
            "Your account details changed during verification. Please sign in again and retry linking your Google account."
          );

          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "7. Expired Google credential (401) prompts fresh Google verification",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser, {
            linkHandler: (route) =>
              route.fulfill({
                status: 401,
                contentType: "application/json",
                body: JSON.stringify({
                  success: false,
                  statusCode: 401,
                  message: "Invalid or expired Google credential.",
                }),
              }),
          });
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          const dialog = await openModalAndPrepareLink(page);
          await dialog.getByRole("button", { name: "Confirm Linking" }).click();

          await dialog.getByRole("alert").waitFor({ state: "visible" });
          assert.equal(
            await dialog.getByRole("alert").innerText(),
            "Invalid or expired Google credential."
          );
          await dialog.getByTestId("mock-google-signin-btn").waitFor({ state: "visible" });
          assert.equal(await page.evaluate(() => localStorage.getItem("token")), MOCK_ACCESS_TOKEN);
          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "8. Modal cancellation clears sensitive state and restores focus",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser);
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          const dialog = await openModalAndPrepareLink(page);

          await dialog.getByRole("button", { name: "Cancel" }).click();
          await dialog.waitFor({ state: "hidden" });
          assert.equal(state.linkRequests.length, 0);

          const activeLabel = await page.evaluate(() => document.activeElement?.textContent?.trim());
          assert.equal(activeLabel, "Link Google Account");

          // Re-open and verify clean state
          await page.getByRole("button", { name: "Link Google Account" }).click();
          const reopened = page.getByRole("dialog");
          await reopened.waitFor({ state: "visible" });
          assert.equal(await reopened.locator('input[name="currentPassword"]').inputValue(), "");
          assert.equal(await reopened.getByTestId("mock-google-signin-btn").isVisible(), true);

          await page.keyboard.press("Escape");
          await reopened.waitFor({ state: "hidden" });

          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "9. Duplicate submission prevention while request is in-flight",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser, {
            linkHandler: async (route, _body, st) => {
              await new Promise((r) => setTimeout(r, 350));
              st.currentUser = { ...st.currentUser, googleLinked: true };
              return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                  success: true,
                  statusCode: 200,
                  message: "Google account linked successfully.",
                  data: { googleLinked: true },
                }),
              });
            },
          });
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          const dialog = await openModalAndPrepareLink(page);

          const confirmBtn = dialog.getByRole("button", { name: "Confirm Linking" });
          await confirmBtn.evaluate((btn) => {
            btn.click();
            btn.click();
            btn.click();
          });

          await page.getByText("Google account linked successfully.").waitFor({ state: "visible" });
          assert.equal(state.linkRequests.length, 1);
          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "10. 400, 429, 500 (safe error), and network failure handling",
        fn: async () => {
          let step = 0;
          const { context, page, state } = await setupMockContext(browser, {
            linkHandler: (route) => {
              step += 1;
              if (step === 1) {
                return route.fulfill({
                  status: 400,
                  contentType: "application/json",
                  body: JSON.stringify({
                    success: false,
                    statusCode: 400,
                    message: "Validation Failed",
                    errors: { currentPassword: "Current password is required." },
                  }),
                });
              }
              if (step === 2) {
                return route.fulfill({
                  status: 429,
                  contentType: "application/json",
                  body: JSON.stringify({
                    success: false,
                    statusCode: 429,
                    message: "Too many login attempts. Please try again later.",
                  }),
                });
              }
              if (step === 3) {
                return route.fulfill({
                  status: 500,
                  contentType: "application/json",
                  body: JSON.stringify({
                    success: false,
                    statusCode: 500,
                    message: "MongoServerError: internal stack trace leaked",
                  }),
                });
              }
              return route.abort("failed");
            },
          });

          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });
          const dialog = await openModalAndPrepareLink(page);
          const confirmBtn = dialog.getByRole("button", { name: "Confirm Linking" });

          await confirmBtn.click();
          assert.equal(await dialog.getByRole("alert").innerText(), "Current password is required.");

          await confirmBtn.click();
          assert.equal(
            await dialog.getByRole("alert").innerText(),
            "Too many login attempts. Please try again later."
          );

          await confirmBtn.click();
          const serverErrText = await dialog.getByRole("alert").innerText();
          assert.equal(serverErrText, "An unexpected server error occurred. Please try again later.");
          assert.ok(!serverErrText.includes("MongoServerError"));

          await confirmBtn.click();
          assert.ok(
            (await dialog.getByRole("alert").innerText()).includes(
              "Unable to connect to the server. Please check your internet connection and try again."
            )
          );

          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
      {
        name: "11. Existing profile editing and password change remain intact",
        fn: async () => {
          const { context, page, state } = await setupMockContext(browser);
          await page.goto(`${baseUrl}/profile`, { waitUntil: "networkidle" });

          // Edit profile
          await page.getByRole("button", { name: "Edit Profile" }).click();
          const fullNameInput = page.locator('input[name="fullName"]');
          await fullNameInput.fill("Aarav Sharma");
          await page.getByRole("button", { name: "Save Changes" }).click();
          await page
            .getByText("Profile updated successfully. Your profile information has been saved.")
            .waitFor({ state: "visible" });
          assert.equal(state.updateRequests.length, 1);
          assert.equal(state.updateRequests[0].fullName, "Aarav Sharma");
          assert.equal(await page.getByText("Google Account", { exact: true }).isVisible(), true);

          // Change password
          await page.getByRole("button", { name: "Change Password" }).click();
          await page.locator('input[name="oldPassword"]').fill(MOCK_PASSWORD);
          await page.locator('input[name="newPassword"]').fill("NewPass@1234");
          await page.locator('input[name="confirm"]').fill("NewPass@1234");
          await page.getByRole("button", { name: "Update Password" }).click();
          await page.getByText("Password changed successfully.").waitFor({ state: "visible" });
          assert.equal(state.changePasswordRequests.length, 1);

          await assertNoSensitiveLeakage(page, state);
          await context.close();
        },
      },
    ];

    for (const testCase of tests) {
      await testCase.fn();
      console.log(`PASS: ${testCase.name}`);
    }

    console.log(`\nAll ${tests.length} Playwright E2E checks passed!`);
  } finally {
    if (browser) await browser.close();
    previewProc.kill("SIGTERM");
  }
};

run().catch((err) => {
  console.error("Playwright verification failed:", err);
  process.exit(1);
});
