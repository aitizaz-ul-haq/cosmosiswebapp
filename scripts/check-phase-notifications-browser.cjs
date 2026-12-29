// Isolated localhost preview only; all APIs are intercepted with invented data.
// NODE_PATH=/tmp/cosmosis-status-tools/node_modules BASE=http://localhost:3101 node scripts/check-phase-notifications-browser.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { harness, eventually } = require("./check-onboarding-verification-browser.cjs");
const OUT = process.env.PHASE_NOTIFICATIONS_OUT || "/tmp/cosmosis-phase-notifications-browser";
fs.mkdirSync(OUT, { recursive: true });
const firstId = "10000000-0000-4000-8000-000000000001";
const secondId = "10000000-0000-4000-8000-000000000002";
const reportId = "10000000-0000-4000-8000-000000000003";
const when = "2026-12-29T10:00:00.000Z";
const remarks = "Invented phase review: identity answers are complete and the supporting details match.";
const checks = [];
async function check(name, run) { await run(); checks.push(name); console.log(`ok ${checks.length} - ${name}`); }

async function fixture(browser, kind, theme = "light", mobile = false) {
  const h = await harness(browser, Buffer.from("%PDF-1.4\n%%EOF"), kind, { theme, mobile });
  const { context, state } = h;
  const reads = new Set();
  const requests = [], posts = [];
  let reported = kind === "officer", secondPending = false;
  const profileId = String(state.profile._id);
  const event = (type, id = firstId, changes = {}) => ({
    id: `onboarding:${type}:${id}`, key: `onboarding:${type}:${id}`, type, eventType: type,
    profileId, clientName: "Invented Phase Client", phase: 1, phaseName: "Personal Details", eventDate: when,
    managerName: "Fixture Investment Manager", completionId: firstId, canSubmit: kind === "manager" && !reported,
    ...changes,
  });
  const report = () => ({ id: reportId, profileId, type: "phase_report", title: "Phase 1 completion report", phase: 1,
    phaseName: "Personal Details", authorId: state.manager.id, authorName: "Fixture Investment Manager", authorRole: "rm",
    createdAt: when, remarks, completionId: firstId });
  const tasks = () => {
    const notifications = [event("phase_completed")];
    if (kind === "officer") notifications.push(event("phase_report_submitted", reportId, { reportId, canSubmit: false, remarks }));
    if (secondPending) notifications.push(event("phase_completed", secondId, { phase: 2, phaseName: "Source of Wealth", completionId: secondId, canSubmit: true }));
    return { notifications,
      pendingPhaseReports: kind === "manager" ? [
        ...(!reported ? [{ id: firstId, completionId: firstId, profileId, clientName: "Invented Phase Client", phase: 1,
          phaseName: "Personal Details", completedAt: when, canSubmit: true }] : []),
        ...(secondPending ? [{ id: secondId, completionId: secondId, profileId, clientName: "Invented Phase Client", phase: 2,
          phaseName: "Source of Wealth", completedAt: when, canSubmit: true }] : []),
      ] : [], serverTime: when };
  };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await context.route("**/api/clients", route => json(route, { success: true, clients: [{ ...state.dto(), createdAt: "2026-12-28T08:00:00.000Z", fullName: "Invented Phase Client" }] }));
  await context.route("**/api/notification-reads", route => {
    requests.push(`${route.request().method()} notification-reads`);
    if (route.request().method() === "GET") return json(route, { reads: [...reads].map(key => ({ key, readAt: when })) });
    const body = route.request().postDataJSON();
    assert.equal(body.profileId, profileId); assert.equal(body.eventId, `onboarding:${body.eventType}:${body.eventType === "phase_report_submitted" ? reportId : body.eventId.split(":").at(-1)}`);
    assert.equal(body.eventDate, when);
    reads.add(body.eventId); return json(route, { read: { key: body.eventId, readAt: when } });
  });
  await context.route("**/api/client-reports/onboarding?tasks=1", route => json(route, tasks()));
  await context.route("**/api/client-reports/onboarding?profileId=*", route => json(route, {
    client: { profileId, fullName: "Invented Phase Client" }, reports: reported ? [report()] : [],
    pendingPhaseReports: tasks().pendingPhaseReports, serverTime: when,
  }));
  await context.route("**/api/client-reports/onboarding", route => {
    assert.equal(route.request().method(), "POST");
    const body = route.request().postDataJSON(); posts.push(body);
    assert.deepEqual(Object.keys(body).sort(), ["completionId", "profileId", "remarks", "requestId"]);
    assert.equal(body.profileId, profileId); assert.equal(body.completionId, firstId); assert.equal(body.remarks, remarks);
    assert(/^[a-f\d-]{36}$/i.test(body.requestId)); reported = true;
    return json(route, { report: report(), serverTime: when }, 201);
  });
  return { ...h, reads, posts, requests, setSecondPending: () => { secondPending = true; } };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    const im = await fixture(browser, "manager");
    try {
      const { page } = im;
      await check("IM receives phase notification and required report action alongside legacy activity", async () => {
        await im.go("notifications");
        const row = page.locator(".notifications-table-page tbody tr").filter({ hasText: "Phase 1 completed" });
        await row.getByRole("button", { name: "Submit report", exact: true }).waitFor();
        assert(await page.locator(".notifications-table-page").getByText("New client added", { exact: true }).isVisible());
        await row.getByRole("button", { name: "Submit report", exact: true }).click();
        const modal = page.locator(".phase-report-overlay .mk-card");
        await modal.waitFor();
        assert(await modal.getByRole("button", { name: "Submit phase report", exact: true }).isDisabled());
        await modal.locator("textarea").fill("   ");
        assert(await modal.getByRole("button", { name: "Submit phase report", exact: true }).isDisabled());
        await modal.locator("textarea").fill(remarks);
        await modal.getByRole("button", { name: "Submit phase report", exact: true }).click();
        await modal.waitFor({ state: "detached" });
        await row.getByRole("button", { name: "Reports", exact: true }).waitFor();
        assert.equal(im.posts.length, 1); assert(im.reads.has(`onboarding:phase_completed:${firstId}`));
        await page.screenshot({ path: path.join(OUT, "im-phase-report-saved.png"), fullPage: true });
      });
      await check("IM read status persists on reload and completed task opens saved report history", async () => {
        await im.go("notifications");
        const row = page.locator(".notifications-table-page tbody tr").filter({ hasText: "Phase 1 completed" });
        await row.getByText("Read", { exact: true }).waitFor();
        await row.getByRole("button", { name: "Reports", exact: true }).click();
        const history = page.locator(".onboarding-reports-history-overlay .mk-card");
        await history.locator(".onboarding-report-reader-list [data-report-id]").first().waitFor();
        await history.locator(".onboarding-report-reader-detail").getByText(remarks, { exact: true }).waitFor();
        assert.equal(await history.getByRole("button", { name: "Open Phase 1 completion report", exact: true }).getAttribute("aria-pressed"), "true");
        await history.locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
      });
      await check("Header reports pending obligations only when opened and follows new report events", async () => {
        const bell = page.locator(".dashboard-header-notifications > button");
        await bell.click(); await page.getByText("Pending phase reports: 0", { exact: true }).waitFor();
        im.setSecondPending(); await page.evaluate(() => window.dispatchEvent(new Event("cosmosis:staff-reports-updated")));
        await page.getByText("Pending phase reports: 1", { exact: true }).waitFor();
        await bell.click();
        await eventually(async () => await page.locator(".notifications-table-page").getByText("Phase 2 completed", { exact: true }).count() === 1, "Phase report notifications refresh live");
        await page.getByRole("combobox", { name: "Filter notifications by read status" }).selectOption("unread");
        assert.equal(await page.locator(".notifications-table-page").getByText("Phase 1 completed", { exact: true }).count(), 0);
        assert(await page.locator(".notifications-table-page").getByText("Phase 2 completed", { exact: true }).isVisible());
      });
      await im.assertClean();
    } finally { await im.context.close(); }

    const co = await fixture(browser, "officer", "dark", true);
    try {
      const { page } = co;
      await check("Compliance sees client/manager phase notices and opens the related submitted report in dark mobile", async () => {
        await co.go("notifications");
        const row = page.locator(".notifications-table-page tbody tr").filter({ hasText: "Phase completion report submitted" });
        await row.getByRole("button", { name: "Reports", exact: true }).waitFor();
        assert((await row.innerText()).includes("Fixture Investment Manager"));
        assert((await row.innerText()).includes("Invented Phase Client"));
        assert.equal(await row.getByRole("button", { name: "Submit report", exact: true }).count(), 0);
        await row.getByRole("button", { name: "Reports", exact: true }).click();
        const history = page.locator(".onboarding-reports-history-overlay .mk-card");
        await history.locator(".onboarding-report-reader-detail").getByText(remarks, { exact: true }).waitFor();
        assert((await history.locator(".onboarding-report-reader-detail").innerText()).includes("Investment Manager"));
        await history.locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
        assert(co.reads.has(`onboarding:phase_report_submitted:${reportId}`));
        const width = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, viewport: innerWidth }));
        assert(width.page <= width.viewport + 1, "Notification actions fit the mobile viewport");
        await page.screenshot({ path: path.join(OUT, "co-mobile-phase-report.png"), fullPage: true });
        await page.locator(".dashboard-header-notifications > button").click();
        await page.getByText("Unread phase notifications: 1", { exact: true }).waitFor();
      });
      await co.assertClean();
    } finally { await co.context.close(); }
    fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ groups: checks.length, checks, fixturesOnly: true }, null, 2));
    console.log(`Passed ${checks.length} phase notification browser groups; all APIs intercepted.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
