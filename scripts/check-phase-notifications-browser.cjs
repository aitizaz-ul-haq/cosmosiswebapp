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
    actorName: type === "phase_report_submitted" ? "Fixture Investment Manager" : "Invented Phase Client",
    actorRole: type === "phase_report_submitted" ? "rm" : "client",
    managerName: "Fixture Investment Manager", completionId: firstId, canSubmit: kind === "manager" && !reported,
    ...changes,
  });
  const report = () => ({ id: reportId, profileId, type: "phase_report", title: "Phase 1 completion report", phase: 1,
    phaseName: "Personal Details", authorId: state.manager.id, authorName: "Fixture Investment Manager", authorRole: "rm",
    createdAt: when, remarks, completionId: firstId });
  const tasks = () => {
    const notifications = [event("phase_completed")];
    if (kind === "manager") notifications.push(event("phase_report_required"));
    if (kind === "officer") notifications.push(event("phase_report_submitted", reportId, { reportId, canSubmit: false, remarks }));
    if (secondPending) notifications.push(event("phase_completed", secondId, { phase: 2, phaseName: "Source of Wealth", completionId: secondId, canSubmit: true }),
      event("phase_report_required", secondId, { phase: 2, phaseName: "Source of Wealth", completionId: secondId, canSubmit: true }));
    return { notifications,
      pendingPhaseReports: kind === "manager" ? [
        ...(!reported ? [{ id: firstId, completionId: firstId, profileId, clientName: "Invented Phase Client", phase: 1,
          phaseName: "Personal Details", completedAt: when, canSubmit: true }] : []),
        ...(secondPending ? [{ id: secondId, completionId: secondId, profileId, clientName: "Invented Phase Client", phase: 2,
          phaseName: "Source of Wealth", completedAt: when, canSubmit: true }] : []),
      ] : [], serverTime: when };
  };
  const clients = () => [{ ...state.dto(), createdAt: "2026-12-28T08:00:00.000Z", fullName: "Invented Phase Client" }];
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await context.route("**/api/notifications", route => {
    assert.equal(route.request().method(), "GET"); requests.push("GET notifications");
    return json(route, { ...tasks(), clients: clients(), reads: [...reads].map(key => ({ key, readAt: when })) });
  });
  await context.route("**/api/notification-reads", route => {
    requests.push(`${route.request().method()} notification-reads`);
    assert.equal(route.request().method(), "PATCH", "Shared notifications feed supplies read receipts");
    const body = route.request().postDataJSON();
    assert.equal(body.profileId, profileId); assert.equal(body.eventId, `onboarding:${body.eventType}:${body.eventType === "phase_report_submitted" ? reportId : body.eventId.split(":").at(-1)}`);
    assert.equal(body.eventDate, when);
    reads.add(body.eventId); return json(route, { read: { key: body.eventId, readAt: when } });
  });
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
const detail = page => page.locator(".notification-reader-detail[data-notification-detail]");
const item = (page, key) => page.locator(`.notification-reader-list [data-notification-key="${key}"]`);
async function open(page, key) {
  await item(page, key).click();
  await eventually(() => detail(page).getAttribute("data-notification-detail").then(value => value === key), `Select ${key}`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    const im = await fixture(browser, "manager");
    const requiredKey = `onboarding:phase_report_required:${firstId}`, completedKey = `onboarding:phase_completed:${firstId}`;
    try {
      const { page } = im;
      await check("IM reader lists phase completion and its required report independently beside legacy activity", async () => {
        await im.go("notifications");
        await item(page, requiredKey).waitFor(); await item(page, completedKey).waitFor();
        assert(await page.locator(".notification-reader-list").getByText("New client added", { exact: true }).isVisible());
        assert.equal(await page.locator(".notifications-reader-page table").count(), 0); assert.equal(im.reads.size, 0);
        await open(page, requiredKey);
        await detail(page).getByRole("button", { name: "Submit report", exact: true }).click();
        const modal = page.locator(".phase-report-overlay .mk-card");
        await modal.waitFor();
        assert(await modal.getByRole("button", { name: "Submit phase report", exact: true }).isDisabled());
        await modal.locator("textarea").fill("   ");
        assert(await modal.getByRole("button", { name: "Submit phase report", exact: true }).isDisabled());
        await modal.locator("textarea").fill(remarks);
        await modal.getByRole("button", { name: "Submit phase report", exact: true }).click();
        await modal.waitFor({ state: "detached" });
        await detail(page).getByRole("button", { name: "Reports", exact: true }).waitFor();
        assert.equal(im.posts.length, 1); assert(im.reads.has(requiredKey)); assert(!im.reads.has(completedKey));
        assert((await item(page, completedKey).getAttribute("class")).includes("is-unread"));
        assert.equal(await page.locator(".notification-reader-pending").count(), 0);
        await page.screenshot({ path: path.join(OUT, "im-phase-report-saved.png"), fullPage: true });
      });
      await check("IM read status persists through reload and saved phase prompts open report history", async () => {
        await im.go("notifications");
        assert(!(await item(page, requiredKey).getAttribute("class")).includes("is-unread"));
        await open(page, requiredKey); await detail(page).getByText("Read", { exact: true }).waitFor();
        await detail(page).getByRole("button", { name: "Reports", exact: true }).click();
        const history = page.locator(".onboarding-reports-history-overlay .mk-card");
        await history.locator(".onboarding-report-reader-list [data-report-id]").first().waitFor();
        await history.locator(".onboarding-report-reader-detail").getByText(remarks, { exact: true }).waitFor();
        assert.equal(await history.getByRole("button", { name: "Open Phase 1 completion report", exact: true }).getAttribute("aria-pressed"), "true");
        await history.locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
        await eventually(() => detail(page).getByRole("button", { name: "Reports", exact: true }).evaluate(element => element === document.activeElement), "Close restores inline Reports action focus");
        assert.equal(im.reads.size, 1);
      });
      await check("Header previews and the reader receive new phase obligations from their shared live feed", async () => {
        const bell = page.locator(".dashboard-header-notifications > button"), menu = page.locator(".dashboard-notification-menu");
        await bell.click(); await menu.locator("[data-notification-preview]").first().waitFor();
        assert.equal(await menu.getByText("Pending phase reports:", { exact: false }).count(), 0);
        im.setSecondPending(); await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        const secondRequired = `onboarding:phase_report_required:${secondId}`, secondCompleted = `onboarding:phase_completed:${secondId}`;
        await menu.locator(`[data-notification-preview="${secondRequired}"]`).waitFor();
        await menu.locator(`[data-notification-preview="${secondCompleted}"]`).waitFor();
        await menu.getByRole("button", { name: "View all notifications", exact: true }).click();
        await item(page, secondRequired).waitFor(); await item(page, secondCompleted).waitFor();
        assert(await page.locator(".notification-reader-pending").getByRole("button", { name: "Submit report", exact: true }).isVisible());
        assert(im.requests.filter(request => request === "GET notifications").length >= 2);
      });
      await check("Unread filtering and read confirmation preserve distinct completion and report-task receipts", async () => {
        await page.getByRole("combobox", { name: "Filter notifications by read status" }).selectOption("unread");
        assert.equal(await item(page, requiredKey).count(), 0);
        const secondRequired = `onboarding:phase_report_required:${secondId}`;
        assert.equal(await item(page, secondRequired).count(), 1);
        await open(page, completedKey); await detail(page).getByText("Read", { exact: true }).waitFor();
        assert.equal(await item(page, completedKey).count(), 0);
        assert(await detail(page).isVisible()); assert(im.reads.has(completedKey)); assert(im.reads.has(requiredKey));
        assert(!im.reads.has(secondRequired));
        await eventually(() => detail(page).evaluate(element => element === document.activeElement), "Confirmed read restores focus when its unread list item is removed");
      });
      await im.assertClean();
    } finally { await im.context.close(); }

    const co = await fixture(browser, "officer", "dark", true);
    try {
      const { page } = co, submittedKey = `onboarding:phase_report_submitted:${reportId}`;
      await check("Compliance reader shows the IM sender, client details and submitted history in dark mobile", async () => {
        await co.go("notifications");
        await item(page, submittedKey).waitFor();
        assert.equal(await item(page, submittedKey).locator(".notification-reader-subject").innerText(), "Fixture Investment Manager");
        await open(page, submittedKey);
        const text = await detail(page).innerText();
        assert(text.includes("Fixture Investment Manager")); assert(text.includes("Invented Phase Client"));
        assert(text.includes("Investment Manager dashboard"));
        assert.equal(await detail(page).getByRole("button", { name: "Submit report", exact: true }).count(), 0);
        await detail(page).getByRole("button", { name: "Reports", exact: true }).click();
        const history = page.locator(".onboarding-reports-history-overlay .mk-card");
        await history.locator(".onboarding-report-reader-detail").getByText(remarks, { exact: true }).waitFor();
        assert((await history.locator(".onboarding-report-reader-detail").innerText()).includes("Investment Manager"));
        await history.locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
        assert(co.reads.has(submittedKey));
        const width = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, viewport: innerWidth }));
        assert(width.page <= width.viewport + 1, "Notification actions fit the mobile viewport");
        await page.screenshot({ path: path.join(OUT, "co-mobile-phase-report.png"), fullPage: true });
        await page.locator(".dashboard-header-notifications > button").click();
        const menu = page.locator(".dashboard-notification-menu");
        await menu.getByText("Unread notifications:", { exact: false }).waitFor();
        assert(!await menu.getByText("Unread notifications: 0", { exact: true }).count());
        assert(await menu.locator(`[data-notification-preview="${submittedKey}"]`).isVisible());
        assert(await menu.getByRole("button", { name: "View all notifications", exact: true }).isVisible());
      });
      await co.assertClean();
    } finally { await co.context.close(); }
    fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ groups: checks.length, checks, fixturesOnly: true }, null, 2));
    console.log(`Passed ${checks.length} phase notification browser groups; all APIs intercepted.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
