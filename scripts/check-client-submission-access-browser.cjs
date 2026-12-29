// Run against an isolated localhost preview with the fixture JWT secret, never port 3000.
// NODE_PATH=/tmp/cosmosis-status-tools/node_modules BASE=http://localhost:3101 node scripts/check-client-submission-access-browser.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { harness, samplePdf, eventually, FINAL_REMARKS } = require("./check-onboarding-verification-browser.cjs");

const OUT = process.env.SUBMISSION_ACCESS_OUT || "/tmp/cosmosis-client-submission-access";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, run) { await run(); results.push(name); console.log(`ok ${results.length} - ${name}`); }
const statusPanel = page => page.locator(".client-onboarding-status-panel");
const phaseModal = page => page.locator(".mk-submission-overlay .mk-card");
const documentModal = page => page.locator(".submitted-documents-viewer-overlay .mk-card");
const privateReads = requests => requests.filter(request => /^(GET|HEAD) \/api\/(client-onboarding(?:\?|\/|$)|client-documents(?:\?|\/|$))/.test(request));
const noSavedContent = async page => {
  assert.equal(await page.locator(".sub-list, .submitted-documents-option, .mk-submission-overlay, .submitted-documents-viewer-overlay").count(), 0,
    "Blocked pages must unmount submitted phases, document options and open viewers");
};

async function noticeChecks(browser, pdf, { theme, mobile }) {
  const h = await harness(browser, pdf, "client", { theme, mobile });
  const { page, context, state, go } = h;
  const original = structuredClone(state.profile);
  const label = `${theme}/${mobile ? "mobile" : "desktop"}`;
  try {
    await check(`${label}: hold and cancellation reuse the Onboarding panel on both submitted pages`, async () => {
      for (const [status, title, icon] of [["on_hold", "Onboarding on hold", "warning"], ["cancelled", "Onboarding cancelled", "cross"]]) {
        state.profile = structuredClone(original); state.profile.status = status;
        await go("onboarding");
        await statusPanel(page).getByRole("heading", { name: title, exact: true }).waitFor();
        const originalMessage = await statusPanel(page).innerText();
        const originalIconColour = await statusPanel(page).locator(".client-onboarding-status-icon").evaluate(element => getComputedStyle(element).color);
        for (const menu of ["submissions", "documents"]) {
          const before = state.requests.length;
          await go(menu);
          await statusPanel(page).getByRole("heading", { name: title, exact: true }).waitFor();
          assert.equal(await statusPanel(page).innerText(), originalMessage, "The same status message/contact must appear on each page");
          assert.equal(await statusPanel(page).locator(`[data-status-icon="${icon}"]`).count(), 1);
          assert.equal(await statusPanel(page).locator(".client-onboarding-status-icon").evaluate(element => getComputedStyle(element).color), originalIconColour);
          assert.equal(await statusPanel(page).getByRole("link", { name: "Contact Investment Manager", exact: true }).getAttribute("href"),
            "mailto:manager@example.test?subject=Onboarding%20status%20enquiry");
          assert.equal(await page.locator(".client-onboarding-status-background").getAttribute("inert"), "");
          assert.equal(await page.locator(".client-onboarding-status-background").getAttribute("aria-hidden"), "true");
          assert.notEqual(await page.locator(".client-onboarding-status-background").evaluate(element => getComputedStyle(element).filter), "none");
          await noSavedContent(page);
          assert.deepEqual(privateReads(state.requests.slice(before)), [], "Blocked visits must not request saved information or documents");
          const bounds = await statusPanel(page).evaluate(element => {
            const box = element.getBoundingClientRect();
            return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: innerWidth, height: innerHeight, pageWidth: document.documentElement.scrollWidth };
          });
          assert(bounds.left >= 0 && bounds.right <= bounds.width + 1 && bounds.top >= 0 && bounds.bottom <= bounds.height + 1, "Status panel fits the viewport");
          assert(bounds.pageWidth <= bounds.width + 1, "Status notice must not cause horizontal scrolling");
          assert.equal(await page.locator("#dashboard-sidebar").evaluate(element => Boolean(element.closest("[inert], .client-onboarding-status"))), false);
          if (mobile) await page.getByRole("button", { name: "Open navigation", exact: true }).click();
          assert(await page.locator("#dashboard-sidebar").getByRole("button", { name: "Settings", exact: true }).isVisible());
          if (mobile) await page.locator("#dashboard-sidebar").getByRole("button", { name: "Close navigation", exact: true }).click();
          await page.screenshot({ path: path.join(OUT, `${theme}-${mobile ? "mobile" : "desktop"}-${status}-${menu}.png`), fullPage: true });
        }
      }
    });
    await check(`${label}: ongoing, review and unavailable clients cannot open submitted data through direct URLs`, async () => {
      for (const [status, title] of [["ongoing", null], ["im_verification", "IM verification"], ["awaiting_verification", "IM verification"],
        ["compliance_verification", "Compliance verification"], ["scheduled", null]]) {
        state.profile = structuredClone(original); state.profile.status = status;
        if (status === "ongoing") { state.profile.onboardingForms.completedSnapshot = null; state.profile.onboarding.status = "in_progress"; }
        for (const menu of ["submissions", "documents"]) {
          const before = state.requests.length;
          await go(menu);
          if (title) await statusPanel(page).getByRole("heading", { name: title, exact: true }).waitFor();
          else await page.locator(".client-onboarding-access-card, .client-onboarding-status-panel").waitFor();
          await noSavedContent(page);
          assert.deepEqual(privateReads(state.requests.slice(before)), [], `${status}/${menu} must not load private saved content`);
          assert.equal(await page.getByRole("link", { name: /View submitted (information|documents)/ }).count(), 0,
            "Blocked notices must not link to the gated pages");
        }
      }
    });
    await check(`${label}: completed clients can read all six phases and supporting documents`, async () => {
      state.profile = structuredClone(original);
      state.complete({ requestId: "10000000-0000-4000-8000-000000000010", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      await go("submissions");
      await page.locator(".sub-list .sub-phase").nth(5).waitFor();
      assert.equal(await page.locator(".sub-list .sub-phase").count(), 6);
      assert.equal(await statusPanel(page).count(), 0, "Completed data pages should show their saved content directly");
      await page.locator(".sub-list .sub-phase").first().getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(page).waitFor();
      assert((await phaseModal(page).innerText()).includes(state.person.fullName));
      await page.keyboard.press("Escape");
      await go("documents");
      await page.locator(".submitted-documents-option").nth(2).waitFor();
      assert.equal(await page.locator(".submitted-documents-option").count(), 3);
      assert.equal(await statusPanel(page).count(), 0);
      await page.locator(".submitted-documents-option").filter({ hasText: "Fixture identity.txt" }).click();
      await documentModal(page).waitFor();
      await documentModal(page).getByText("Invented supporting document contents for verification review.", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      assert(state.requests.includes("GET /api/client-onboarding"));
      assert(state.requests.includes("GET /api/client-documents/mine"));
      assert.equal(state.requests.filter(request => /^(POST|PATCH|PUT|DELETE) \/api\/(client-onboarding|client-documents)/.test(request)).length, 0);
    });
    await check(`${label}: live hold/cancel updates close open data viewers and stop subsequent saved-content reads`, async () => {
      for (const [menu, status, title] of [["submissions", "on_hold", "Onboarding on hold"], ["documents", "cancelled", "Onboarding cancelled"]]) {
        state.profile = structuredClone(original);
        state.complete({ requestId: "10000000-0000-4000-8000-000000000011", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
        await go(menu);
        if (menu === "submissions") {
          await page.locator(".sub-list .sub-phase").first().getByRole("button", { name: "View", exact: true }).click();
          await phaseModal(page).waitFor();
        } else {
          await page.locator(".submitted-documents-option").filter({ hasText: "Fixture identity.txt" }).click();
          await documentModal(page).waitFor();
        }
        state.profile.status = status;
        await page.evaluate(() => window.dispatchEvent(new Event("cosmosis:onboarding-updated")));
        await statusPanel(page).getByRole("heading", { name: title, exact: true }).waitFor();
        await noSavedContent(page);
        assert.equal(await page.locator("main.site-main").evaluate(element => element.inert), false, "Unmounted data viewers must release their inert focus lock");
        const after = state.requests.length;
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await page.waitForTimeout(300);
        assert.deepEqual(privateReads(state.requests.slice(after)), [], "Blocked pages must stop their saved-content refresh subscriptions");
      }
    });
    await h.assertClean();
  } catch (error) {
    await page.screenshot({ path: path.join(OUT, `${theme}-${mobile ? "mobile" : "desktop"}-failure.png`), fullPage: true });
    fs.writeFileSync(path.join(OUT, "failure.txt"), await page.locator("body").innerText());
    fs.writeFileSync(path.join(OUT, "failure-state.json"), JSON.stringify({ url: page.url(), requests: state.requests, errors: state.errors, unexpected: state.unexpected }, null, 2));
    throw error;
  } finally { await context.close(); }
}

async function statusLoadingChecks(browser, pdf) {
  const h = await harness(browser, pdf, "client");
  const { page, context, state, go } = h;
  try {
    await check("A delayed status lookup cannot flash or request submitted data before completion is known", async () => {
      let release;
      const ready = new Promise(resolve => { release = resolve; });
      await context.route("**/api/clients/me?view=status", async route => {
        await ready;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, status: "cancelled", assignedRm: state.manager, onboarding: state.profile.onboarding }) });
      });
      const navigation = go("submissions");
      await page.locator(".menu-options").first().waitFor({ state: "attached" });
      await page.waitForTimeout(300);
      await noSavedContent(page);
      assert.deepEqual(privateReads(state.requests), [], "Status loading must not mount the saved-content reader");
      release();
      await navigation;
      await statusPanel(page).getByRole("heading", { name: "Onboarding cancelled", exact: true }).waitFor();
      await noSavedContent(page);
      assert.deepEqual(privateReads(state.requests), []);
    });
    await check("A failed status lookup keeps submitted documents closed and offers Retry", async () => {
      await context.unroute("**/api/clients/me?view=status");
      await context.route("**/api/clients/me?view=status", route => route.fulfill({ status: 503, contentType: "application/json",
        body: JSON.stringify({ error: "Fixture status check unavailable. Please try again." }) }));
      await go("documents");
      await page.locator(".client-onboarding-access-card").getByText("Fixture status check unavailable. Please try again.", { exact: true }).waitFor();
      assert(await page.getByRole("button", { name: "Retry", exact: true }).isVisible());
      await noSavedContent(page);
      assert.deepEqual(privateReads(state.requests), []);
    });
    await check("Blocked clients without an assigned contact see a disabled contact button and explanation", async () => {
      await context.unroute("**/api/clients/me?view=status");
      await context.route("**/api/clients/me?view=status", route => route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ success: true, status: "on_hold", assignedRm: null, onboarding: state.profile.onboarding }) }));
      await go("submissions");
      await statusPanel(page).getByRole("heading", { name: "Onboarding on hold", exact: true }).waitFor();
      assert(await statusPanel(page).getByRole("button", { name: "Contact Investment Manager", exact: true }).isDisabled());
      await statusPanel(page).getByText("Your Investment Manager's contact details are unavailable.", { exact: true }).waitFor();
      await noSavedContent(page);
      assert.deepEqual(privateReads(state.requests), []);
    });
    await h.assertClean();
  } finally { await context.close(); }
}

(async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    await noticeChecks(browser, pdf, { theme: "light", mobile: false });
    await noticeChecks(browser, pdf, { theme: "dark", mobile: true });
    await statusLoadingChecks(browser, pdf);
    fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ groups: results.length, checks: results, fixturesOnly: true }, null, 2));
    console.log(`Passed ${results.length} client submitted-access browser groups; all APIs intercepted.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
