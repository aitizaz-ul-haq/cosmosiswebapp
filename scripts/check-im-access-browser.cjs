// IM-facing permission regressions. All APIs use invented intercepted fixtures.
// Run against an isolated localhost preview, never the user's development server.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");
const { harness, samplePdf, eventually } = require("./check-onboarding-verification-browser.cjs");
const { attachReportFixture } = require("./check-onboarding-report-history-browser.cjs");
const OUT = process.env.IM_ACCESS_OUT || "/tmp/cosmosis-im-access-browser";
fs.mkdirSync(OUT, { recursive: true });
const checks = [];
const check = async (name, run) => { await run(); checks.push(name); console.log(`ok ${checks.length} - ${name}`); };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const focus = page => page.evaluate(() => window.dispatchEvent(new Event("focus")));

async function unlock(page) {
  const pad = page.locator("[data-passkey-pad]");
  await pad.waitFor();
  for (const digit of ["1", "2", "3", "4"]) await pad.getByRole("button", { name: digit, exact: true }).click();
  await pad.press("Enter");
  await pad.waitFor({ state: "detached" });
}

async function managerChecks(browser, pdf) {
  const h = await harness(browser, pdf, "manager"), { page, state, context, go } = h;
  await attachReportFixture(h);
  await context.route("**/api/me", route => state.actor.isActive === false
    ? json(route, { error: "Unauthorized" }, 401) : json(route, { success: true, user: state.actor }));
  await context.route("**/api/me/passkeys*", route => json(route, { sections: { information: { isDefault: false }, documents: { isDefault: false } } }));
  await context.route("**/api/me/passkeys/verify", route => json(route, { success: true }));
  await context.route("**/api/client-documents", route => json(route, { success: true, clients: [{ ...state.dto(),
    documents: state.dto().documents.map(document => ({ ...document, previewType: document.mimeType === "application/pdf" ? "pdf" : "text" })),
    documentCount: 3, totalSizeBytes: 1234, unknownSizeCount: 0 }] }));
  const flags = state.actor.imPermissions = { submittedInformation: true, submittedDocuments: true, downloadData: true, addClients: true };
  try {
    await check("IM client creation switches off and a revoked open form closes on live refresh", async () => {
      await go("clients");
      const add = page.getByRole("button", { name: "Add Client", exact: true });
      assert(await add.isEnabled());
      await add.click();
      await page.getByRole("heading", { name: "Add Client", exact: true }).waitFor();
      flags.addClients = false;
      await focus(page);
      await eventually(() => add.isDisabled(), "Creation permission refresh");
      assert.equal(await page.getByRole("heading", { name: "Add Client", exact: true }).count(), 0);
      flags.addClients = true;
      await focus(page);
      await eventually(() => add.isEnabled(), "Creation permission restored");
      assert.equal(await page.getByRole("heading", { name: "Add Client", exact: true }).count(), 0);
    });
    await check("Information permission blocks deep links before pass keys or saved-answer requests mount", async () => {
      flags.submittedInformation = false;
      const before = state.requests.filter(request => request.includes("/api/client-onboarding")).length;
      await go("submissions");
      await page.getByRole("heading", { name: "Access restricted", exact: true }).waitFor();
      assert.equal(await page.locator("[data-passkey-pad], .sub-list, .mk-submission-overlay").count(), 0);
      assert.equal(state.requests.filter(request => request.includes("/api/client-onboarding")).length, before);
    });
    await check("Document permission blocks deep links before lists, pass keys and previews mount", async () => {
      flags.submittedDocuments = false;
      await go("documents");
      await page.getByRole("heading", { name: "Access restricted", exact: true }).waitFor();
      assert.equal(await page.locator("[data-passkey-pad], [data-document-client-id], iframe").count(), 0);
    });
    await check("The document reader permits supporting files while independently restricting filled forms", async () => {
      flags.submittedInformation = false; flags.submittedDocuments = true; flags.downloadData = true;
      await go("documents"); await unlock(page);
      const before = state.requests.filter(request => request.includes("/api/client-onboarding/pdf")).length;
      await page.locator("[data-document-client-id]").first().click();
      const viewer = page.locator(".submitted-documents-viewer-overlay .mk-card");
      await viewer.locator("[data-document-reader-id]").filter({ hasText: "Filled Onboarding Form.pdf" }).click();
      await viewer.locator(".submitted-documents-reader-detail").getByRole("heading", { name: "Access restricted", exact: true }).waitFor();
      assert.equal(await viewer.locator("iframe").count(), 0);
      assert(await viewer.getByRole("button", { name: "Open Document in New Tab", exact: true }).isDisabled());
      assert.equal(state.requests.filter(request => request.includes("/api/client-onboarding/pdf")).length, before);
      await viewer.locator("[data-document-reader-id]").filter({ hasText: "Fixture identity.txt" }).click();
      await viewer.getByText("Invented supporting document contents for verification review.", { exact: true }).waitFor();
      assert.equal(await viewer.getByRole("link", { name: "Open Document in New Tab", exact: true }).count(), 1);
      await viewer.getByRole("button", { name: "Back to Documents", exact: true }).click();
    });
    await check("Download permission preserves private PDF preview and hides export controls", async () => {
      flags.submittedInformation = true; flags.submittedDocuments = true; flags.downloadData = false;
      await go("documents"); await unlock(page);
      await page.locator("[data-document-client-id]").first().click();
      const viewer = page.locator(".submitted-documents-viewer-overlay .mk-card");
      await viewer.waitFor();
      await viewer.locator("[data-document-reader-id]").filter({ hasText: "Filled Onboarding Form.pdf" }).click();
      assert(await viewer.getByRole("button", { name: "Open Document in New Tab", exact: true }).isDisabled());
      assert.equal(await viewer.locator("a[href]").count(), 0);
      await viewer.locator("iframe").waitFor();
      assert((await viewer.locator("iframe").getAttribute("src")).includes("toolbar=0"));
      await page.screenshot({ path: `${OUT}/restricted-downloads.png`, fullPage: true });
    });
    await check("Live document revocation removes an already open PDF and the protected document list", async () => {
      flags.submittedDocuments = false; await focus(page);
      await page.getByRole("heading", { name: "Access restricted", exact: true }).waitFor();
      assert.equal(await page.locator(".submitted-documents-viewer-overlay, [data-document-client-id], iframe").count(), 0);
    });
    await check("Live information revocation unmounts saved answers in final IM verification", async () => {
      flags.submittedDocuments = true; flags.submittedInformation = true;
      await go("verification");
      await page.locator(".verification-table tbody tr").first().getByRole("button", { name: "Verify", exact: true }).click();
      await page.locator(".verification-phase-list .sub-phase").first().waitFor();
      flags.submittedInformation = false; await focus(page);
      await page.getByRole("heading", { name: "Access restricted", exact: true }).waitFor();
      assert.equal(await page.locator(".verification-phase-list, .verification-document-list, #verification-im-remarks").count(), 0);
      await page.locator(".onboarding-report-overlay .mk-footer").getByRole("button", { name: "Close", exact: true }).click();
    });
    await check("Deactivation ends an existing IM session on refresh", async () => {
      state.actor.isActive = false; await focus(page);
      await page.waitForURL("**/login");
      assert.equal(await page.locator("#dashboard-sidebar").count(), 0);
    });
    await h.assertClean();
  } finally { await context.close(); }
}

async function mobileChecks(browser, pdf) {
  const h = await harness(browser, pdf, "manager", { theme: "dark", mobile: true });
  h.state.actor.imPermissions = { submittedInformation: false, submittedDocuments: false, addClients: false, downloadData: false };
  await attachReportFixture(h);
  try {
    await check("Dark mobile restricted pages retain navigation and fit the viewport", async () => {
      for (const menu of ["submissions", "documents"]) {
        await h.go(menu);
        await h.page.getByRole("heading", { name: "Access restricted", exact: true }).waitFor();
        assert(await h.page.getByRole("button", { name: "Open navigation", exact: true }).isVisible());
        assert(await h.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await h.page.screenshot({ path: `${OUT}/restricted-mobile.png`, fullPage: true });
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

(async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    await managerChecks(browser, pdf); await mobileChecks(browser, pdf);
    fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ groups: checks.length, checks, fixturesOnly: true }, null, 2));
    console.log(`Passed ${checks.length} IM-facing permission browser groups.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
