// Run only against the isolated localhost preview used by the verification harness.
// NODE_PATH=/tmp/cosmosis-browser-tools/node_modules BASE=http://localhost:3101 node scripts/check-onboarding-records-browser.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { harness, samplePdf, eventually, FINAL_REMARKS, IM_REMARKS, ORIGINAL_NAME } = require("./check-onboarding-verification-browser.cjs");
const { attachReportFixture } = require("./check-onboarding-report-history-browser.cjs");
const OUT = process.env.RECORDS_OUT || "/tmp/cosmosis-verification-stages/records";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, work) { await work(); results.push(name); console.log(`ok ${results.length} - ${name}`); }
const oid = (number) => number.toString(16).padStart(24, "0");

async function staffChecks(browser, pdf, kind, theme = "light", mobile = false) {
  const h = await harness(browser, pdf, kind, { theme, mobile });
  await attachReportFixture(h);
  const { context, page, state, go } = h;
  const json = (route, value) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(value) });
  const documents = () => ({ ...state.dto(), documents: state.dto().documents, documentCount: 3, totalSizeBytes: 1234, unknownSizeCount: 0 });
  await context.route("**/api/me/passkeys*", (route) => json(route, { sections: { information: { isDefault: false }, documents: { isDefault: false } } }));
  await context.route("**/api/me/passkeys/verify", (route) => json(route, { success: true }));
  await context.route("**/api/client-onboarding?list=1", (route) => json(route, { success: true, clients: [state.details(), { ...state.details(), profileId: oid(2020), username: "fixture.other", fullName: "Other Fixture Client" }] }));
  await context.route("**/api/client-documents", (route) => json(route, { success: true, clients: [documents(), { ...documents(), profileId: oid(2020), fullName: "Other Fixture Client", documents: [{ id: "other-only", name: "Other client's document", url: "/must-not-request-other-client" }] }] }));
  const rows = () => page.locator(".records-table tbody tr");
  const portfolio = () => page.locator(".onboarding-portfolio-overlay .mk-card");
  const unlock = async () => {
    const pad = page.locator("[data-passkey-pad]"); await pad.waitFor();
    for (const digit of ["1", "2", "3", "4"]) await pad.getByRole("button", { name: digit, exact: true }).click();
    await pad.press("Enter"); await pad.waitFor({ state: "detached" });
  };
  try {
    await check(`${kind}/${theme}/${mobile ? "mobile" : "desktop"}: Records excludes clients before compliance finishes`, async () => {
      await go("records"); await page.getByRole("heading", { name: "Records", exact: true }).waitFor();
      assert.equal(await rows().locator(".management-row-action").count(), 0);
      state.verifyIm({ requestId: "10000000-0000-4000-8000-000000000001", revision: state.profile.onboardingForms.revision, remarks: IM_REMARKS });
      await go("records"); assert.equal(await rows().locator(".management-row-action").count(), 0);
    });
    await check(`${kind}: completed Records has 10 rows, page two begins at record 11 and survives refresh`, async () => {
      state.complete({ requestId: "10000000-0000-4000-8000-000000000002", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      state.queueCount = 12; await go("records");
      await rows().nth(9).waitFor(); assert.equal(await rows().count(), 10);
      assert((await rows().first().innerText()).includes(ORIGINAL_NAME));
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await eventually(async () => (await rows().first().innerText()).includes("Fixture Client 11"), "Page two starts at 11");
      assert.equal(await rows().count(), 2);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.waitForTimeout(3300);
      assert((await rows().first().innerText()).includes("Fixture Client 11"));
      await page.getByRole("button", { name: "First", exact: true }).click(); await rows().nth(9).waitFor();
      const lines = await rows().first().locator(".management-row-action").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().y));
      assert.equal(new Set(lines.map(Math.round)).size, 1, "Actions stay on the same line");
      await page.screenshot({ path: path.join(OUT, `${kind}-${theme}-${mobile ? "mobile" : "desktop"}-records.png`), fullPage: true });
    });
    await check(`${kind}: Records View information preserves its pass-key gate and reads the matching client inline`, async () => {
      await rows().first().getByRole("button", { name: "View information", exact: true }).click();
      assert.equal(await portfolio().locator('[data-portfolio-section="information"]').getAttribute("aria-expanded"), "true");
      assert.equal(await portfolio().locator('[data-portfolio-item^="information:"]').count(), 0, "Protected information stays behind the section pass key");
      await unlock(); await portfolio().locator('[data-portfolio-item^="information:"]').first().waitFor();
      assert((await portfolio().innerText()).includes(ORIGINAL_NAME));
      const savedSection = state.details().phases[0].sections[0];
      const savedContent = await portfolio().locator("[data-portfolio-detail]").innerText();
      assert(savedContent.includes(savedSection.title));
      assert(savedContent.includes(savedSection.fields.find((field) => field.key === "holder1.email").value));
      assert(!(await portfolio().innerText()).includes("Other Fixture Client"));
      assert.equal((await page.locator('.menu-options[aria-current="page"] .menu-options-label').textContent()).trim(), "Records");
      assert.equal(await page.locator(".mk-card").count(), 1, "Saved data stays in one Portfolio reader");
      await portfolio().locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
      await rows().nth(9).waitFor();
    });
    await check(`${kind}: Records View docs preserves its separate pass-key gate and reads the matching documents inline`, async () => {
      await rows().first().getByRole("button", { name: "View docs", exact: true }).click();
      assert.equal(await portfolio().locator('[data-portfolio-section="documents"]').getAttribute("aria-expanded"), "true");
      assert.equal(await portfolio().locator('[data-portfolio-item^="documents:"]').count(), 0, "Protected documents require a fresh section pass key");
      await unlock(); await portfolio().locator('[data-portfolio-item^="documents:"]').first().waitFor();
      assert.equal(await portfolio().locator('[data-portfolio-item^="documents:"]').count(), documents().documents.length);
      await portfolio().locator(".submitted-documents-text-preview").waitFor();
      assert((await portfolio().locator(".submitted-documents-text-preview").innerText()).includes("Invented supporting document contents"));
      assert.equal(await portfolio().getByText("Other client's document", { exact: true }).count(), 0);
      assert.equal((await page.locator('.menu-options[aria-current="page"] .menu-options-label').textContent()).trim(), "Records");
      assert.equal(await page.locator(".mk-card").count(), 1);
      await portfolio().locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
      await rows().nth(9).waitFor();
    });
    await check(`${kind}: Records Reports history retains both reviewers' remarks and final report access`, async () => {
      await go("records"); await rows().nth(9).waitFor();
      await rows().first().getByRole("button", { name: "Reports", exact: true }).click();
      const history = page.locator(".onboarding-reports-history-overlay .mk-card");
      await history.locator(".onboarding-report-reader-list [data-report-id]").first().waitFor();
      await history.locator('input[type="search"]').fill("verification");
      await history.getByRole("button", { name: "Open IM verification report", exact: true }).click();
      await history.locator(".onboarding-report-reader-detail").getByText(IM_REMARKS, { exact: true }).waitFor();
      await history.getByRole("button", { name: "Open Compliance verification report", exact: true }).click();
      await history.locator(".onboarding-report-reader-detail").getByText(FINAL_REMARKS, { exact: true }).waitFor();
      await history.locator(".mk-footer").getByRole("button", { name: "Final Onboarding Report", exact: true }).click();
      const card = page.locator(".verification-report-overlay .mk-card");
      await card.getByText(IM_REMARKS, { exact: true }).waitFor();
      assert((await card.innerText()).includes(FINAL_REMARKS));
      assert.equal(await card.locator("textarea").count(), 0);
      await card.locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
      await history.locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
    });
    await h.assertClean();
  } finally { await context.close(); }
}

async function clientTableChecks(browser, pdf, kind) {
  const h = await harness(browser, pdf, kind);
  const statuses = ["ongoing", "on_hold", "cancelled", "approval_pending", "under_review", "register", "scheduled", "im_verification", "compliance_verification", "completed"];
  const clients = Array.from({ length: 12 }, (_, index) => ({ ...h.state.dto(), _id: oid(3000 + index), userId: oid(4000 + index), profileId: oid(3000 + index), fullName: `Colour Fixture ${index + 1}`, status: statuses[index % statuses.length], phone: "0123456789", onboardingType: "individual" }));
  await h.context.route("**/api/clients", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, clients }) }));
  try {
    await check(`${kind}: Clients excludes completed records and retains active colours, pagination and Edit last`, async () => {
      await h.go("clients"); const rows = h.page.locator('[data-table="clients"] tbody tr');
      await rows.nth(9).waitFor(); assert.equal(await rows.count(), 10);
      const colours = await rows.evaluateAll((nodes) => nodes.map((row) => {
        const badge = [...row.querySelectorAll("td span")].find((node) => node.style.backgroundColor && node.style.borderRadius === "999px");
        return badge ? getComputedStyle(badge).backgroundColor : "missing";
      }));
      assert(!colours.includes("missing")); assert.equal(new Set(colours).size, 9, "Each active lifecycle status has its own colour");
      assert.equal(await rows.locator("td").filter({ hasText: /^Colour Fixture 10$/ }).count(), 0, "Completed clients stay out of the active Clients table");
      assert.deepEqual(await rows.first().locator(".management-row-action").allTextContents(), ["Email", "Info", "Delete", "Edit"]);
      await h.page.getByRole("button", { name: "Next", exact: true }).click();
      await eventually(async () => (await rows.first().innerText()).includes("Colour Fixture 12"), "Page two follows ten active records, excluding completed clients");
      assert.equal(await rows.count(), 1);
      await h.assertClean();
    });
  } finally { await h.context.close(); }
}

async function activeLifecycleChecks(browser, pdf, kind) {
  const h = await harness(browser, pdf, kind);
  const { page, state, context, go } = h;
  let records = [];
  const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  const client = (number, status = "ongoing") => ({ ...state.dto(), _id: oid(5000 + number), userId: oid(6000 + number),
    profileId: oid(5000 + number), fullName: `Lifecycle Client ${number}`, username: `lifecycle.client.${number}`,
    status, phone: "0123456789", onboardingType: "individual" });
  await context.route("**/api/clients", route => json(route, { success: true, clients: records }));
  await context.route("**/api/onboarding-verification?records=1", route => json(route, { success: true, clients: records.filter(record => record.status === "completed") }));
  try {
    for (const [menu, selector] of [["clients", '[data-table="clients"] tbody tr'], ["onboardingstatus", ".onbs-block"]]) {
      await check(`${kind}: ${menu} removes completed clients during live refresh and clamps the last active page`, async () => {
        records = Array.from({ length: 12 }, (_, index) => client(index + 1));
        await go(menu);
        const rows = page.locator(selector); await rows.nth(9).waitFor();
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await eventually(async () => (await rows.first().innerText()).includes("Lifecycle Client 11"), "Page two begins with active client11");
        if (menu === "clients") {
          await rows.first().getByRole("button", { name: "Info", exact: true }).click();
          await page.locator(".mk-client-info-overlay .mk-card").waitFor();
        } else {
          await rows.first().locator(".onbs-client-summary").click();
          await rows.first().locator(".onbs-detail").waitFor();
        }
        records = records.map((record, index) => index >= 9 ? { ...record, status: "completed" } : record);
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await eventually(async () => await rows.count() === 9 && (await rows.first().innerText()).includes("Lifecycle Client 1"),
          "Completing the last page clamps to the remaining nine active rows");
        assert.equal(await rows.filter({ hasText: /Lifecycle Client (10|11|12)\b/ }).count(), 0);
        assert.equal(await page.locator(".mk-client-info-overlay, .onbs-block.is-open").count(), 0,
          "Completed clients leave no open info or expanded onboarding view behind");
        assert.equal(await page.locator('.onbs-status-capsule').filter({ hasText: /^Completed$/ }).count(), 0);
        await go("records");
        await page.locator(".records-table tbody tr").nth(2).waitFor();
        const completed = page.locator(".records-table tbody tr");
        assert.equal(await completed.count(), 3);
        assert((await completed.allTextContents()).every(text => text.includes("Completed")));
        assert.equal(await completed.getByRole("button", { name: "Reports", exact: true }).count(), 3);
      });
    }
    await h.assertClean();
  } finally { await context.close(); }
}

(async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    if (process.env.RECORDS_SCOPE !== "active") {
      await staffChecks(browser, pdf, "manager");
      await staffChecks(browser, pdf, "officer", "dark", true);
    }
    await clientTableChecks(browser, pdf, "manager");
    await clientTableChecks(browser, pdf, "officer");
    await activeLifecycleChecks(browser, pdf, "manager");
    await activeLifecycleChecks(browser, pdf, "officer");
    fs.writeFileSync(path.join(OUT, process.env.RECORDS_SCOPE ? `${process.env.RECORDS_SCOPE}-results.json` : "results.json"), JSON.stringify({ groups: results.length, checks: results, fixturesOnly: true }, null, 2));
    console.log(`Passed ${results.length} Records/pagination/palette browser groups; all APIs intercepted.`);
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
