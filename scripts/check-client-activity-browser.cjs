// Actual client readers/forms with invented, strictly intercepted localhost APIs.
// NODE_PATH=/tmp/cosmosis-im-access-tools/node_modules BASE=http://localhost:3101 node scripts/check-client-activity-browser.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");
const { harness, samplePdf, eventually } = require("./check-onboarding-verification-browser.cjs");
const OUT = process.env.CLIENT_ACTIVITY_OUT || "/tmp/cosmosis-client-activity-browser";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, run) { await run(); results.push(name); console.log(`ok ${results.length} - ${name}`); }

async function run(browser, pdf, theme, mobile) {
  const h = await harness(browser, pdf, "client", { theme, mobile }), { page, state } = h;
  const label = `${theme}/${mobile ? "mobile" : "desktop"}`;
  state.profile.status = "ongoing"; state.profile.onboardingForms.completedSnapshot = null;
  state.profile.onboardingForms.phases[5].completedAt = null;
  state.profile.onboardingForms.phases[5].sections[0].completedAt = null;
  try {
    await h.go("onboarding");
    await check(`${label}: timeline reads and collapsed phase details do not report a phase start`, async () => {
      await page.locator("#onb-phase-trigger-1").click();
      await page.locator("#onb-start-phase-1").waitFor();
      assert.equal((state.activityPosts || []).length, 0);
    });
    await check(`${label}: only reaching the end records each prerequisite review`, async () => {
      await page.locator("#onb-phase-trigger-0").click();
      const modal = page.locator(".onb-prerequisites-backdrop .onb-modal"), body = modal.locator(".onb-modal-body");
      await modal.waitFor(); assert.equal((state.activityPosts || []).length, 0);
      const next = modal.getByRole("button", { name: "Next", exact: true }); assert(await next.isDisabled());
      await body.evaluate(element => { element.scrollTop = element.scrollHeight; element.dispatchEvent(new Event("scroll", { bubbles: true })); });
      await eventually(() => (state.activityPosts || []).some(entry => entry.prerequisite === "charges"), "charges review recorded");
      await body.dispatchEvent("scroll"); await page.waitForTimeout(100);
      assert.equal(state.activityPosts.filter(entry => entry.prerequisite === "charges").length, 1);
      await next.click(); assert.equal(state.activityPosts.filter(entry => entry.prerequisite === "terms").length, 0);
      await body.evaluate(element => { element.scrollTop = element.scrollHeight; element.dispatchEvent(new Event("scroll", { bubbles: true })); });
      await eventually(() => state.activityPosts.some(entry => entry.prerequisite === "terms"), "terms review recorded");
      assert.deepEqual(state.activityPosts, [{ type: "prerequisite_reviewed", prerequisite: "charges" }, { type: "prerequisite_reviewed", prerequisite: "terms" }]);
      await modal.locator(".onb-modal-close").click();
    });
    await check(`${label}: opening the actual draft form records the phase, with no client-selected recipient`, async () => {
      await page.locator("#onb-start-phase-1").click(); await page.locator(".onb-v2 .onb-modal").waitFor();
      await eventually(() => state.activityPosts.some(entry => entry.type === "phase_started"), "phase start recorded");
      assert.deepEqual(state.activityPosts.filter(entry => entry.type === "phase_started"), [{ type: "phase_started", phase: 1 }]);
      await page.locator(".onb-v2 .onb-modal-close").click(); await page.locator(".onb-v2").waitFor({ state: "detached" });
      assert.equal(state.patches.length, 0, "Opening and closing a form does not invent a saved completion");
      await page.screenshot({ path: `${OUT}/${theme}-${mobile ? "mobile" : "desktop"}.png`, fullPage: true });
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

(async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    await run(browser, pdf, "light", false); await run(browser, pdf, "dark", true);
    fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ groups: results.length, checks: results, fixturesOnly: true }, null, 2));
    console.log(`Passed ${results.length} client activity browser groups; every API intercepted.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
