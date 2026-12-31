// Actual staff pages with invented mixed lifecycle fixtures; all APIs are intercepted.
// NODE_PATH=/tmp/cosmosis-browser-tools/node_modules BASE=http://localhost:3101 node scripts/check-completed-client-visibility-browser.cjs
// Use the isolated preview and dummy secret documented by the shared harness.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");
const { harness, samplePdf, eventually, ORIGINAL_NAME } = require("./check-onboarding-verification-browser.cjs");
const { attachReportFixture, INITIAL_REMARKS } = require("./check-onboarding-report-history-browser.cjs");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const { buildSavedSubmissions } = loadServerModule("src/lib/onboarding/contract.js");
const OUT = process.env.COMPLETED_CLIENT_OUT || "/tmp/cosmosis-completed-client-visibility";
const ACTIVE_NAME = "Invented Operational Client";
const ACTIVE_ID = "eeeeeeeeeeeeeeeeeeeeeeee";
const checks = [];
fs.mkdirSync(OUT, { recursive: true });
const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
async function check(name, run) { await run(); checks.push(name); console.log(`ok ${checks.length} - ${name}`); }
async function unlock(container) {
  const pad = container.locator("[data-passkey-pad]");
  await pad.waitFor();
  for (const digit of "1234") await pad.getByRole("button", { name: digit, exact: true }).click();
  await pad.press("Enter");
  await pad.waitFor({ state: "detached" });
}
async function refresh(page) { await page.evaluate(() => window.dispatchEvent(new Event("focus"))); }

async function run(browser, pdf, kind, mobile) {
  const h = await harness(browser, pdf, kind, { theme: mobile ? "dark" : "light", mobile });
  const { page, context, state } = h;
  await attachReportFixture(h, { completed: true });
  const fixture = { activeStatus: "ongoing", reads: {} };
  const completed = () => ({ ...state.dto(), username: ORIGINAL_NAME, createdAt: "2026-12-10T10:00:00.000Z",
    assignedToUserId: state.manager.id, assignedToName: state.manager.fullName, reportCount: 1 });
  const operational = () => ({ ...completed(), _id: ACTIVE_ID, profileId: ACTIVE_ID, userId: ACTIVE_ID,
    fullName: ACTIVE_NAME, username: ACTIVE_NAME, email: "operational@example.test", status: fixture.activeStatus,
    onboarding: { ...completed().onboarding, status: fixture.activeStatus === "completed" ? "approved" : "in_progress" } });
  const clients = () => [completed(), operational()];
  const count = path => { fixture.reads[path] = (fixture.reads[path] || 0) + 1; };
  await context.route("**/api/clients*", route => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/clients") return route.fallback();
    assert.equal(route.request().method(), "GET"); count("clients");
    const status = url.searchParams.get("status");
    return json(route, { success: true, clients: clients().filter(client => !status || client.status === status) });
  });
  await context.route("**/api/users?*", route => json(route, { users: [state.manager], count: 1 }));
  await context.route("**/api/me/passkeys", route => json(route, { sections: { information: { isDefault: false }, documents: { isDefault: false } } }));
  await context.route("**/api/me/passkeys/verify", route => {
    const body = route.request().postDataJSON();
    assert.equal(body.passKey, "1234");
    assert(["information", "documents"].includes(body.section));
    return json(route, { success: true });
  });
  await context.route("**/api/client-onboarding?*", route => {
    const params = new URL(route.request().url()).searchParams;
    count("information");
    if (params.get("list") === "1") return json(route, { success: true, clients: clients().map(client => ({ ...client,
      phases: buildSavedSubmissions({ ...state.details(), status: client.status }) })) });
    const id = params.get("profileId");
    assert([String(state.profile._id), ACTIVE_ID].includes(id));
    return json(route, { ...state.details(), ...(id === ACTIVE_ID ? operational() : completed()) });
  });
  await context.route("**/api/client-documents", route => {
    count("documents");
    return json(route, { success: true, clients: clients().map(client => ({ ...client,
      documents: client.documents.map(document => ({ ...document, previewType: document.mimeType === "text/plain" ? "text" : "pdf" })),
      documentCount: client.documents.length, totalSizeBytes: 2048, unknownSizeCount: 0 })) });
  });
  await context.route("**/api/client-reports*", route => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/client-reports") return route.fallback();
    count("reports");
    if (url.searchParams.has("profileId")) return json(route, { client: operational(), reports: [], serverTime: "2026-12-30T10:00:00.000Z" });
    // Deliberately include completed data to verify the UI independently of API filtering.
    return json(route, { clients: clients(), serverTime: "2026-12-30T10:00:00.000Z" });
  });
  await context.route("**/api/notifications", route => json(route, { clients: [completed()], notifications: [], pendingPhaseReports: [], reads: [] }));
  const label = `${kind}/${mobile ? "mobile-dark" : "desktop-light"}`;
  const assertActiveOnly = async target => {
    await eventually(async () => (await target.innerText()).includes(ACTIVE_NAME), "An operational client remains visible");
    assert(!(await target.innerText()).includes(ORIGINAL_NAME), "A completed client is absent from operational rows");
  };
  try {
    for (const [menu, selector, gated] of [
      ["clients", ".generic-table tbody", false],
      ["onboardingstatus", ".onbs-list", false],
      ["submissions", ".sub-list", true],
      ["documents", ".submitted-documents-page tbody", true],
      ["reports", ".client-reports-table tbody", false],
    ]) {
      await check(`${label}: ${menu} hides completed clients and removes newly completed rows on refresh`, async () => {
        fixture.activeStatus = "ongoing";
        await h.go(menu);
        if (gated) await unlock(page);
        const target = page.locator(selector);
        await assertActiveOnly(target);
        fixture.activeStatus = "completed";
        await refresh(page);
        await eventually(async () => !(await page.locator(".dashboard-content-stage").innerText()).includes(ACTIVE_NAME), "Completed status removes the operational row");
        assert(!(await page.locator(".dashboard-content-stage").innerText()).includes(ORIGINAL_NAME));
      });
    }
    await check(`${label}: completing a client closes its open submitted-information reader`, async () => {
      fixture.activeStatus = "ongoing";
      await h.go("submissions"); await unlock(page);
      await page.locator(".sub-list").getByRole("button", { name: "View latest submission", exact: true }).click();
      const reader = page.locator(".mk-submission-overlay .mk-card"); await reader.waitFor();
      fixture.activeStatus = "completed"; await refresh(page);
      await reader.waitFor({ state: "detached" });
    });
    await check(`${label}: completing a client closes its open document reader`, async () => {
      fixture.activeStatus = "ongoing";
      await h.go("documents"); await unlock(page);
      await page.locator(`[data-document-client-id="${ACTIVE_ID}"]`).click();
      const reader = page.locator(".submitted-documents-viewer-overlay .mk-card"); await reader.waitFor();
      fixture.activeStatus = "completed"; await refresh(page);
      await reader.waitFor({ state: "detached" });
    });
    await check(`${label}: completing a client closes its open manual-report reader`, async () => {
      fixture.activeStatus = "ongoing";
      await h.go("reports");
      await page.locator(`[data-report-client="${ACTIVE_ID}"][data-report-mode="history"]`).click();
      const reader = page.locator(".client-report-overlay .mk-card"); await reader.waitFor();
      fixture.activeStatus = "completed"; await refresh(page);
      await reader.waitFor({ state: "detached" });
    });
    await check(`${label}: dashboard client activity/submissions exclude completed clients while aggregate counts remain`, async () => {
      fixture.activeStatus = "ongoing";
      await h.go("dashboard");
      const rows = page.locator(kind === "manager" ? ".dsh-page--rm .dsh-row-bottom" : ".dsh-grid--supervisor-bottom .dsh-panel").first();
      await assertActiveOnly(rows);
      assert((await page.locator(".dsh-stats").innerText()).includes("Completed Onboardings"));
    });
    await check(`${label}: Records retains completed information, documents and original reports`, async () => {
      await h.go("records");
      const row = page.locator(".records-table tbody tr").filter({ hasText: ORIGINAL_NAME }); await row.waitFor();
      assert.equal(await page.locator(".records-table tbody tr").filter({ hasText: ACTIVE_NAME }).count(), 0);
      await row.getByRole("button", { name: "View information", exact: true }).click();
      const portfolio = page.locator(".onboarding-portfolio-overlay .mk-card");
      await unlock(portfolio);
      await portfolio.locator('[data-portfolio-item^="information:"]').first().waitFor();
      assert((await portfolio.locator("[data-portfolio-detail]").innerText()).length > 100);
      await portfolio.locator('[data-portfolio-section="documents"]').click(); await unlock(portfolio);
      await portfolio.locator('[data-portfolio-item^="documents:"]').filter({ hasText: "Fixture address.txt" }).click();
      await portfolio.getByText("Invented supporting document contents for verification review.", { exact: true }).waitFor();
      await portfolio.locator('[data-portfolio-section="reports"]').click();
      await portfolio.locator('[data-portfolio-item^="reports:"]').first().waitFor();
      assert((await portfolio.locator("[data-portfolio-detail]").innerText()).includes(INITIAL_REMARKS));
      await page.screenshot({ path: `${OUT}/${kind}-${mobile ? "mobile-dark" : "desktop-light"}-records.png`, fullPage: true });
      await portfolio.locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
    });
    await check(`${label}: completed clients retain historical notification messages`, async () => {
      await h.go("notifications");
      const messages = page.locator("button[data-notification-key]");
      await messages.first().waitFor();
      assert((await messages.allTextContents()).some(text => text.includes(ORIGINAL_NAME)));
      await messages.filter({ hasText: "Onboarding completed" }).first().click();
      assert((await page.locator("[data-notification-detail]").innerText()).includes(ORIGINAL_NAME));
    });
    await h.assertClean();
  } catch (error) {
    await page.screenshot({ path: `${OUT}/${kind}-failure.png`, fullPage: true });
    fs.writeFileSync(`${OUT}/${kind}-failure.json`, JSON.stringify({ error: error.stack, fixture, state: { unexpected: state.unexpected, errors: state.errors }, text: await page.locator("body").innerText() }, null, 2));
    throw error;
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const pdf = await samplePdf();
    for (const kind of ["manager", "officer"]) for (const mobile of [false, true]) await run(browser, pdf, kind, mobile);
    fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ checks, total: checks.length }, null, 2));
    console.log(`Passed ${checks.length} completed-client visibility browser groups; all API data was invented and intercepted.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
