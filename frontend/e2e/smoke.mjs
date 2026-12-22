// End-to-end smoke test: drives the real UI against running frontend + backend servers.
//   BASE_URL      frontend URL (default http://localhost:3000)
//   BROWSER_PATH  path to a Chromium-based browser (Chrome / Edge). Defaults to Edge on Windows.
// Usage: start the backend and `npm run start`, then `npm run test:e2e`.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const executablePath = process.env.BROWSER_PATH || (process.platform === "win32" ? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" : undefined);

const browser = await chromium.launch({ executablePath, headless: true });
const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const step = async (name, fn) => {
  process.stdout.write(`• ${name} … `);
  await fn();
  console.log("ok");
};

try {
  await step("protected page redirects to sign-in", async () => {
    await page.goto(`${BASE}/dashboard`);
    await page.waitForURL(/\/login/);
  });
  await step("register a new account", async () => {
    await page.goto(`${BASE}/register`);
    await page.fill("#display_name", "Smoke Test");
    await page.fill("#email", `smoke${Date.now()}@example.com`);
    await page.fill("#password", "smoke-pass-12345");
    await page.click("button[type=submit]");
    await page.waitForURL(/\/dashboard/);
    await page.getByText("Starter templates").waitFor();
  });
  await step("create a scenario from a template", async () => {
    await page.goto(`${BASE}/templates`);
    await page.getByRole("button", { name: "Use the Negosyo template" }).click();
    await page.waitForURL(/\/scenarios\/[^/]+$/);
    await page.locator(".react-flow__node").first().waitFor();
    assert.equal(await page.locator(".react-flow__node").count(), 8);
    await page.getByText("No validation problems").waitFor();
  });
  let run1;
  await step("run the simulation and view results", async () => {
    await page.getByRole("button", { name: /Run simulation/ }).click();
    await page.waitForURL(/\/simulations\/[^/]+$/);
    await page.getByText("Variables to show").waitFor();
    await page.locator(".recharts-surface").first().waitFor();
    run1 = page.url().split("/").pop();
  });
  await step("consequence graph inspector explains a node", async () => {
    await page.getByRole("tab", { name: "Consequence graph" }).click();
    await page.locator(".react-flow__node", { hasText: "Cash" }).first().click();
    await page.getByText("Incoming relationships").waitFor();
  });
  await step("PDF report downloads", async () => {
    const res = await page.request.get(`${BASE}/api/runs/${run1}/report.pdf`);
    assert.equal(res.status(), 200);
    assert.equal(res.headers()["content-type"], "application/pdf");
    assert.ok((await res.body()).subarray(0, 4).toString() === "%PDF");
  });
  let run2;
  await step("branch, change decisions, re-run", async () => {
    await page.getByRole("button", { name: "Branch scenario" }).click();
    await page.fill("#b-label", "Weekly restocking");
    await page.getByRole("button", { name: "Create branch" }).click();
    await page.getByText("Branch: Weekly restocking").waitFor();
    await page.getByRole("tab", { name: /Decisions/ }).click();
    await page.getByRole("switch", { name: /Apply this decision/ }).nth(0).click();
    await page.getByRole("switch", { name: /Apply this decision/ }).nth(3).click();
    await page.getByRole("button", { name: /Save & run simulation/ }).click();
    await page.waitForURL(/\/simulations\/[^/]+$/);
    await page.getByText("Variables to show").waitFor();
    run2 = page.url().split("/").pop();
    assert.notEqual(run1, run2);
  });
  await step("compare the two runs", async () => {
    await page.goto(`${BASE}/compare?runs=${run1},${run2}`);
    await page.getByText("Like-for-like comparison").waitFor();
    await page.getByText("Timeline difference").waitFor();
  });
  await step("sign out", async () => {
    await page.getByRole("button", { name: /Smoke Test/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL(/\/login/);
    const me = await page.request.get(`${BASE}/api/auth/me`);
    assert.equal(me.status(), 401);
  });
  assert.deepEqual(errors, [], "browser errors:\n" + errors.join("\n"));
  console.log("\nAll smoke checks passed.");
} finally {
  await browser.close();
}
