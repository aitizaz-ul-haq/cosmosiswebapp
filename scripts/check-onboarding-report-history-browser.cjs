// Isolated localhost only. All APIs are intercepted; no live client data is used.
// NODE_PATH=/tmp/cosmosis-status-tools/node_modules BASE=http://localhost:3101 node scripts/check-onboarding-report-history-browser.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { harness, samplePdf, eventually, IM_REMARKS, FINAL_REMARKS, ORIGINAL_NAME } = require("./check-onboarding-verification-browser.cjs");
const load = createServerModuleLoader();
const {
  createOnboardingReportEvent, onboardingReportHistory, pendingPhaseReports, onboardingPhaseNotifications,
} = load("src/lib/onboarding/reportHistory.js");
const OUT = process.env.REPORT_HISTORY_OUT || "/tmp/cosmosis-onboarding-report-history";
fs.mkdirSync(OUT, { recursive: true });
const checks = [];
async function check(name, work) { await work(); checks.push(name); console.log(`ok ${checks.length} - ${name}`); }
const iso = day => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const INITIAL_REMARKS = "Initial Investment Manager assessment before compliance approval.";
const REVIEW_REMARKS = "Compliance needs further evidence before approval.";
const APPROVAL_REMARKS = "Compliance has checked the additional evidence and approves registration.";
const PHASE_REMARKS = "The Investment Manager reviewed the completed phase and its supporting answers.";

// Reuse the real pure history/task serialization with invented HTTP state. The
// real route and atomic write authorization are checked by the offline API suite.
async function attachReportFixture(h, { completed = false, pending = false } = {}) {
  const { state, context } = h;
  const fixture = { phasePosts: [], decisionPosts: [], reads: new Map(), requests: [], failPhaseSaves: 0, failHistory: false };
  const officer = { id: "000000000000000000000005", role: "supervisor", fullName: "Fixture Compliance Officer" };
  const add = (type, actor, remarks, day, extra = {}) => createOnboardingReportEvent({ type, actor, remarks, ...extra }, new Date(iso(day)));
  state.profile.createdAt = new Date(iso(10));
  state.profile.createdByUserId = state.manager.id;
  state.profile.createdByNameSnapshot = state.manager.fullName;
  state.profile.createdByRoleSnapshot = "rm";
  state.profile.rmRemarks = INITIAL_REMARKS;
  state.profile.onboardingReportEvents = [
    add("initial_submission", state.manager, INITIAL_REMARKS, 10),
    add("compliance_under_review", officer, REVIEW_REMARKS, 11, { requestId: uuid(101) }),
    add("compliance_approval", officer, APPROVAL_REMARKS, 12, { requestId: uuid(102) }),
  ];
  for (const phase of state.profile.onboardingForms.phases) {
    const completion = createOnboardingReportEvent({ type: "phase_completed", actor: state.person,
      phase: phase.phase, completedAt: phase.completedAt, revision: state.profile.onboardingForms.revision,
      managerId: state.manager.id, managerName: state.manager.fullName,
    }, new Date(phase.completedAt));
    completion.completionId = completion.id;
    state.profile.onboardingReportEvents.push(completion);
    if (!(pending && phase.phase === 1)) state.profile.onboardingReportEvents.push(add("phase_report", state.manager,
      `${PHASE_REMARKS} Phase ${phase.phase}.`, 19, { phase: phase.phase, completionId: completion.id,
        completedAt: phase.completedAt, revision: completion.revision, requestId: uuid(200 + phase.phase),
        managerId: state.manager.id, managerName: state.manager.fullName }));
  }
  const manual = [{ _id: "000000000000000000000777", profileId: state.profile._id, authorId: state.manager.id,
    authorName: state.manager.fullName, remarks: "A saved interim Investment Manager report.", createdAt: new Date(iso(15)), progress: 65, phases: [] }];
  fixture.addManualReport = report => manual.push({ profileId: state.profile._id, authorId: state.manager.id,
    authorName: state.manager.fullName, createdAt: new Date(iso(22)), progress: 100, phases: [], ...report });
  if (completed) {
    state.complete({ requestId: uuid(300), revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
    state.profile.onboardingImVerification.verifiedAt = iso(20);
    state.profile.onboardingVerification.imVerification.verifiedAt = iso(20);
    state.profile.onboardingVerification.completedAt = iso(21);
    state.profile.onboarding.approvedAt = iso(21);
    state.finalReport = state.dto().finalReport;
  }
  const client = () => ({ ...(state.profile.onboardingForms?.completedSnapshot ? state.dto() : {
    profileId: String(state.profile._id), userId: state.person.id, username: state.person.username,
    email: state.person.email, status: state.profile.status, onboarding: state.profile.onboarding,
  }), fullName: ORIGINAL_NAME, assignedToName: state.manager.fullName,
    assignedToEmail: state.manager.email, assignedToUserId: state.manager.id, createdAt: iso(10), phone: "0123456789", onboardingType: "individual" });
  fixture.history = () => onboardingReportHistory(state.profile, manual);
  fixture.tasks = () => pendingPhaseReports(state.profile, state.actor, ORIGINAL_NAME);
  fixture.notifications = () => onboardingPhaseNotifications(state.profile, state.actor, ORIGINAL_NAME, state.manager.fullName);
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await context.route("**/api/client-reports/onboarding*", async route => {
    const request = route.request(), params = new URL(request.url()).searchParams;
    fixture.requests.push(`${request.method()} ${request.url()}`);
    if (request.method() === "GET") {
      if (fixture.failHistory) return json(route, { error: "Fixture history unavailable. Please try again." }, 503);
      if (params.get("tasks") === "1") return json(route, { pendingPhaseReports: fixture.tasks(), notifications: fixture.notifications(), serverTime: iso(20) });
      return json(route, { client: client(), reports: fixture.history(), pendingPhaseReports: fixture.tasks(), serverTime: iso(20) });
    }
    const body = request.postDataJSON(); fixture.phasePosts.push(body);
    if (fixture.failPhaseSaves-- > 0) return json(route, { error: "Fixture report save unavailable. Please try again." }, 503);
    if (state.actor.role !== "rm") return json(route, { error: "Forbidden" }, 403);
    if (!body.remarks?.trim()) return json(route, { error: "Enter remarks for this report." }, 400);
    const existing = state.profile.onboardingReportEvents.find(event => event.type === "phase_report" && event.requestId === body.requestId);
    if (existing) return json(route, { report: fixture.history().find(report => report.id === existing.id) });
    const task = fixture.tasks().find(task => task.id === body.completionId && task.canSubmit);
    if (!task) return json(route, { error: "The phase completion changed. Refresh and try again." }, 409);
    const report = add("phase_report", state.actor, body.remarks.trim(), 19, { phase: task.phase, completionId: task.id,
      completedAt: new Date(task.completedAt), revision: task.revision, requestId: body.requestId,
      managerId: state.manager.id, managerName: state.manager.fullName });
    state.profile.onboardingReportEvents.push(report);
    return json(route, { report: fixture.history().find(entry => entry.id === report.id), pendingPhaseReports: fixture.tasks(), serverTime: iso(20) }, 201);
  });
  await context.route("**/api/clients*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname !== "/api/clients") return route.fallback();
    if (request.method() === "GET") {
      const status = url.searchParams.get("status");
      return json(route, { success: true, clients: !status || state.profile.status === status ? [client()] : [] });
    }
    const body = request.postDataJSON(); fixture.decisionPosts.push(body);
    if (!body.remarks?.trim() || !body.requestId) return json(route, { error: "Enter remarks for this report." }, 400);
    state.profile.onboardingReportEvents.push(add(body.action === "review" ? "compliance_under_review" : "compliance_approval",
      state.actor, body.remarks.trim(), body.action === "review" ? 11 : 12, { requestId: body.requestId }));
    state.profile.status = body.action === "review" ? "under_review" : "register";
    return json(route, { success: true, client: client() });
  });
  await context.route("**/api/client-reports", route => json(route, { clients: [{ ...client(), reportCount: manual.length }], serverTime: iso(20) }));
  await context.route("**/api/notification-reads", route => {
    if (route.request().method() === "GET") return json(route, { reads: [...fixture.reads.values()] });
    const body = route.request().postDataJSON();
    const event = fixture.notifications().find(event => event.key === body.eventId && event.eventDate === body.eventDate);
    const key = event?.key || `${body.profileId}:${body.eventType}:${body.eventDate}`;
    const read = { key, readAt: iso(20) }; fixture.reads.set(key, read);
    return json(route, { read });
  });
  return fixture;
}

module.exports = { attachReportFixture, INITIAL_REMARKS, REVIEW_REMARKS, APPROVAL_REMARKS, PHASE_REMARKS };

const historyCard = page => page.locator(".onboarding-reports-history-overlay .mk-card");
const historyItems = page => historyCard(page).locator(".onboarding-report-reader-list [data-report-id]");
const historyDetail = page => historyCard(page).locator(".onboarding-report-reader-detail");
const historySearch = page => historyCard(page).locator('input[type="search"]');
async function cardDimensions(card) {
  return card.evaluate(element => { const box = element.getBoundingClientRect(); return { width: box.width, height: box.height }; });
}
async function actualDocumentViewerDimensions(h) {
  const { page, state, context } = h;
  const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await context.route("**/api/me/passkeys*", route => json(route, { sections: { information: { isDefault: false }, documents: { isDefault: false } } }));
  await context.route("**/api/me/passkeys/verify", route => json(route, { success: true }));
  await context.route("**/api/client-documents", route => json(route, { success: true, clients: [{ ...state.dto(),
    documents: state.dto().documents, documentCount: 3, totalSizeBytes: 1234, unknownSizeCount: 0 }] }));
  await h.go("documents");
  const pad = page.locator("[data-passkey-pad]"); await pad.waitFor();
  for (const digit of ["1", "2", "3", "4"]) await pad.getByRole("button", { name: digit, exact: true }).click();
  await pad.press("Enter"); await pad.waitFor({ state: "detached" });
  await page.locator("[data-document-client-id]").first().click();
  const review = page.locator(".submitted-documents-review-overlay .mk-card");
  await review.locator(".submitted-documents-option").first().click();
  await review.getByRole("button", { name: "View Doc", exact: true }).click();
  const viewer = page.locator(".submitted-documents-viewer-overlay .mk-card");
  await viewer.waitFor();
  const dimensions = await cardDimensions(viewer);
  await page.keyboard.press("Escape");
  await viewer.waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  return dimensions;
}
async function cleanDialogBounds(card) {
  const bounds = await card.evaluate(element => {
    const box = element.getBoundingClientRect(), body = element.querySelector(".mk-body");
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom,
      width: innerWidth, height: innerHeight, bodyWidth: body.clientWidth, bodyScroll: body.scrollWidth };
  });
  assert(bounds.left >= -1 && bounds.right <= bounds.width + 1 && bounds.top >= -1 && bounds.bottom <= bounds.height + 1,
    "Report dialog must fit its viewport");
  assert(bounds.bodyScroll <= bounds.bodyWidth + 1, "Report dialog must not overflow horizontally");
}
async function historyChecks(browser, pdf, kind, theme = "light", mobile = false) {
  const h = await harness(browser, pdf, kind, { theme, mobile });
  const fixture = await attachReportFixture(h, { completed: true });
  const { page, state, go } = h;
  const label = `${kind}/${theme}/${mobile ? "mobile" : "desktop"}`;
  let documentDimensions;
  try {
    await check(`${label}: Reports is a main sidebar page immediately above Records`, async () => {
      await go("records");
      if (mobile) await page.getByRole("button", { name: "Open navigation", exact: true }).click();
      const sidebar = page.locator("#dashboard-sidebar");
      const reports = sidebar.getByRole("button", { name: "Reports", exact: true });
      assert.equal(await reports.evaluate(element => Boolean(element.closest(".menu-group"))), false);
      const labels = (await sidebar.locator(".menu-options").allTextContents()).map(text => text.trim());
      assert.equal(labels.indexOf("Reports") + 1, labels.indexOf("Records"));
      if (mobile) {
        assert(await reports.isVisible());
        await sidebar.getByRole("button", { name: "Close navigation", exact: true }).click();
      } else assert(await reports.isVisible());
    });
    await check(`${label}: report reader matches the document viewer and shows its first complete report immediately`, async () => {
      documentDimensions = await actualDocumentViewerDimensions(h);
      await go("records");
      const row = page.locator(".records-table tbody tr").first();
      assert.deepEqual(await row.locator(".management-row-action").allTextContents(), ["View information", "View docs", "Reports"]);
      await row.getByRole("button", { name: "Reports", exact: true }).click();
      await historyItems(page).nth(11).waitFor();
      assert.equal(await historyItems(page).count(), 12, "Every report is available in the scrollable sidebar");
      const first = await historyItems(page).first().innerText();
      assert(first.includes("Initial IM report"));
      assert(first.includes("2026") && /\d{2}:\d{2}:\d{2}/.test(first), "History displays the recorded date and time");
      assert.deepEqual(await cardDimensions(historyCard(page)), documentDimensions, "Reader and actual document viewer have identical dimensions");
      const dates = fixture.history().map(report => report.createdAt);
      assert.deepEqual(dates, [...dates].sort(), "Actual history is oldest first");
      await cleanDialogBounds(historyCard(page));
      await historyDetail(page).getByText(INITIAL_REMARKS, { exact: true }).waitFor();
      assert.equal(await historyItems(page).first().getAttribute("aria-pressed"), "true");
      assert((await historyDetail(page).innerText()).includes(state.manager.fullName));
      assert((await historyDetail(page).innerText()).includes("Investment Manager"));
      assert.equal(await historyCard(page).locator("textarea").count(), 0, "Saved historical remarks remain read-only");
      assert.equal(await historyCard(page).getByRole("button", { name: "Back to reports", exact: true }).count(), 0);
    });
    await check(`${label}: reports retain compliance decisions and both final verification remarks with their original authors`, async () => {
      for (const [title, remarks, author] of [
        ["Compliance under-review report", REVIEW_REMARKS, "Fixture Compliance Officer"],
        ["Compliance approval report", APPROVAL_REMARKS, "Fixture Compliance Officer"],
        ["IM verification report", IM_REMARKS, state.manager.fullName],
        ["Compliance verification report", FINAL_REMARKS, "Fixture Compliance Officer"],
      ]) {
        await historyCard(page).getByRole("button", { name: `Open ${title}`, exact: true }).click();
        await historyDetail(page).getByText(remarks, { exact: true }).waitFor();
        assert((await historyDetail(page).innerText()).includes(author));
        assert(await historyDetail(page).locator("time[datetime]").count());
        assert.equal(await historyCard(page).getByRole("button", { name: `Open ${title}`, exact: true }).getAttribute("aria-pressed"), "true");
      }
      await historySearch(page).fill("verification");
      assert.equal(await historyItems(page).count(), 2, "Search narrows sidebar reports without a separate detail screen");
      await historySearch(page).fill("");
      await page.screenshot({ path: path.join(OUT, `${kind}-${theme}-${mobile ? "mobile" : "desktop"}-history.png`), fullPage: true });
      await historyCard(page).locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
      assert.equal(await page.locator("main.site-main").evaluate(element => element.inert), false);
    });
    await check(`${label}: the report list scrolls and keyboard selection preserves complete long report text above its author metadata`, async () => {
      const longRemarks = Array.from({ length: 36 }, (_, index) => `Review paragraph ${index + 1}: All recorded answers and supporting evidence have been checked in detail.`).join("\n\n");
      for (let index = 0; index < 24; index += 1) fixture.addManualReport({ _id: (800 + index).toString(16).padStart(24, "0"),
        remarks: index === 23 ? longRemarks : `Historical interim report ${index + 1}.`, createdAt: new Date(`2026-12-22T10:00:${String(index).padStart(2, "0")}.000Z`) });
      await page.locator(".records-table tbody tr").first().getByRole("button", { name: "Reports", exact: true }).click();
      await historyItems(page).nth(35).waitFor();
      const list = historyCard(page).locator(".onboarding-report-reader-list");
      assert(await list.evaluate(element => element.scrollHeight > element.clientHeight), "Long report history scrolls inside its sidebar");
      await historyItems(page).first().focus();
      await historyItems(page).first().press("End");
      const last = historyItems(page).last();
      await eventually(async () => await last.getAttribute("aria-pressed") === "true", "End selects the last report");
      assert.equal(await historyDetail(page).locator(".onboarding-report-reader-remarks").innerText(), longRemarks);
      const order = await historyDetail(page).evaluate(element => {
        const title = element.querySelector(".onboarding-report-reader-title").getBoundingClientRect();
        const remarks = element.querySelector(".onboarding-report-reader-remarks").getBoundingClientRect();
        const author = element.querySelector(".onboarding-report-reader-metadata").getBoundingClientRect();
        return { titleBottom: title.bottom, remarksTop: remarks.top, remarksBottom: remarks.bottom, authorTop: author.top };
      });
      assert(order.titleBottom <= order.remarksTop + 1 && order.remarksBottom <= order.authorTop + 1, "Complete report lies between its title and author metadata");
      assert.deepEqual(await cardDimensions(historyCard(page)), documentDimensions, "Long content keeps the same fixed viewer dimensions");
      await last.press("Home");
      await eventually(async () => await historyItems(page).first().getAttribute("aria-pressed") === "true", "Home selects the first report");
      await historyDetail(page).getByText(INITIAL_REMARKS, { exact: true }).waitFor();
      await historyCard(page).locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
    });
    await check(`${label}: history failure offers Retry and does not fabricate empty records`, async () => {
      fixture.failHistory = true;
      await page.locator(".records-table tbody tr").first().getByRole("button", { name: "Reports", exact: true }).click();
      await historyCard(page).getByRole("alert").waitFor();
      assert((await historyCard(page).getByRole("alert").innerText()).includes("Fixture history unavailable"));
      fixture.failHistory = false;
      await historyCard(page).getByRole("button", { name: "Retry", exact: true }).click();
      await historyItems(page).first().waitFor();
      await page.keyboard.press("Escape");
      await historyCard(page).waitFor({ state: "detached" });
    });
    await h.assertClean();
  } catch (error) {
    await page.screenshot({ path: path.join(OUT, `${kind}-${theme}-failure.png`), fullPage: true });
    throw error;
  } finally { await h.context.close(); }
}

async function decisionChecks(browser, pdf) {
  const h = await harness(browser, pdf, "officer");
  const fixture = await attachReportFixture(h);
  const { page, state, go } = h;
  state.profile.status = "approval_pending";
  // This scenario exercises pre-onboarding decisions, not the submitted snapshot.
  state.profile.onboardingForms.completedSnapshot = null;
  try {
    await check("Compliance must enter under-review remarks before changing the client's status", async () => {
      await go("approvals");
      await page.locator(".generic-table tbody tr").first().getByRole("button", { name: "Details", exact: true }).click();
      await page.locator(".mk-client-info-overlay, .mk-client-wide-details-overlay, .mk-overlay").filter({ has: page.getByRole("button", { name: "Review", exact: true }) })
        .getByRole("button", { name: "Review", exact: true }).click();
      const card = page.locator(".compliance-decision-overlay .mk-card");
      await card.getByRole("heading", { name: "Under-review remarks", exact: true }).first().waitFor();
      const save = card.getByRole("button", { name: "Move to Under review", exact: true });
      assert(await save.isDisabled());
      await card.locator("textarea").fill("   "); assert(await save.isDisabled());
      assert.equal(fixture.decisionPosts.length, 0);
      await card.locator("textarea").fill(REVIEW_REMARKS);
      await save.click(); await card.waitFor({ state: "detached" });
      assert.equal(state.profile.status, "under_review");
      assert.equal(fixture.decisionPosts[0].remarks, REVIEW_REMARKS);
      assert.match(fixture.decisionPosts[0].requestId, /^[a-f\d-]{36}$/i);
    });
    await check("Compliance approval also requires its own remarks and records the original decision", async () => {
      await go("underreview");
      await page.locator(".generic-table tbody tr").first().getByRole("button", { name: "Details", exact: true }).click();
      await page.getByRole("button", { name: "Approve", exact: true }).click();
      const card = page.locator(".compliance-decision-overlay .mk-card");
      await card.locator("textarea").waitFor();
      const save = card.getByRole("button", { name: "Approve", exact: true });
      assert(await save.isDisabled());
      await card.locator("textarea").fill(APPROVAL_REMARKS);
      await save.click(); await card.waitFor({ state: "detached" });
      assert.equal(state.profile.status, "register");
      assert.equal(fixture.decisionPosts[1].remarks, APPROVAL_REMARKS);
      assert(fixture.history().some(report => report.remarks === REVIEW_REMARKS));
      assert(fixture.history().some(report => report.remarks === APPROVAL_REMARKS));
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

async function notificationChecks(browser, pdf) {
  const h = await harness(browser, pdf, "manager");
  const fixture = await attachReportFixture(h, { pending: true });
  const { page, state, go } = h;
  try {
    await check("A completed phase creates an actionable IM notification with compulsory report remarks", async () => {
      await go("notifications");
      const row = page.locator(".notifications-table-page tbody tr").filter({ has: page.getByRole("button", { name: "Submit report", exact: true }) });
      await row.waitFor();
      assert((await row.innerText()).includes(ORIGINAL_NAME));
      await row.getByRole("button", { name: "Submit report", exact: true }).click();
      const card = page.locator(".phase-report-overlay .mk-card");
      await card.locator("textarea").waitFor();
      const save = card.getByRole("button", { name: "Submit phase report", exact: true });
      assert(await save.isDisabled());
      await card.locator("textarea").fill("  "); assert(await save.isDisabled());
      assert.equal(fixture.phasePosts.length, 0);
      await card.locator("textarea").fill(PHASE_REMARKS);
      fixture.failPhaseSaves = 1;
      await save.click(); await card.getByRole("alert").waitFor();
      assert.equal(await card.locator("textarea").inputValue(), PHASE_REMARKS);
      await card.getByRole("button", { name: "Retry", exact: true }).click();
      await card.waitFor({ state: "detached" });
      assert.equal(fixture.phasePosts.length, 2);
      assert.deepEqual(fixture.phasePosts[0], fixture.phasePosts[1], "A failed save retries the same stable request identity");
      assert.equal(fixture.tasks().length, 0);
      assert(fixture.history().some(report => report.remarks === PHASE_REMARKS));
      await eventually(async () => await page.getByRole("button", { name: "Submit report", exact: true }).count() === 0,
        "The submitted task disappears after success");
    });
    await check("Phase notifications retain read state and expose original report history", async () => {
      const row = page.locator(".notifications-table-page tbody tr").filter({ hasText: "Phase 1 completed" });
      await row.getByRole("button", { name: /Open Phase 1 completed/i }).click();
      const card = page.locator(".notification-details-overlay .mk-card");
      await card.waitFor();
      await eventually(async () => fixture.reads.size > 0, "A phase notification gets a persisted receipt");
      await card.getByRole("button", { name: "View onboarding reports", exact: true }).click();
      await historyItems(page).first().waitFor();
      await historySearch(page).fill(PHASE_REMARKS);
      await historyCard(page).getByRole("button", { name: "Open Phase 1 completion report", exact: true }).click();
      await historyDetail(page).getByText(PHASE_REMARKS, { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await go("notifications");
      await page.locator(".notifications-table-page tbody tr").filter({ hasText: "Phase 1 completed" }).waitFor();
      assert((await page.locator(".notifications-table-page tbody tr").filter({ hasText: "Phase 1 completed" }).innerText()).includes("Read"));
      await page.screenshot({ path: path.join(OUT, "manager-phase-notifications.png"), fullPage: true });
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

async function verificationTaskChecks(browser, pdf) {
  const h = await harness(browser, pdf, "manager");
  const fixture = await attachReportFixture(h, { pending: true });
  const { page, state, go } = h;
  try {
    await check("Final IM verification waits for the required phase report and resumes after it is saved", async () => {
      await go("verification");
      await page.locator('.verification-table [data-verification-mode="review"]').first().click();
      const card = page.locator(".verification-report-overlay .mk-card");
      await card.locator("#verification-im-remarks").waitFor();
      assert(await card.locator("#verification-im-remarks").isDisabled());
      assert(await card.locator(".mk-footer").getByRole("button", { name: "Verify", exact: true }).isDisabled());
      assert.equal(state.posts.length, 0, "Verification must not be submitted while a phase report is outstanding");
      await card.getByRole("button", { name: "Submit phase report", exact: true }).click();
      const phase = page.locator(".phase-report-overlay .mk-card");
      await phase.locator("textarea").fill(PHASE_REMARKS);
      await phase.getByRole("button", { name: "Submit phase report", exact: true }).click();
      await phase.waitFor({ state: "detached" });
      await card.locator("#verification-im-remarks").waitFor();
      await eventually(async () => await card.locator("#verification-im-remarks").isEnabled(),
        "Verification remarks reload after saving its last required phase report");
      await card.locator("#verification-im-remarks").fill(IM_REMARKS);
      await eventually(async () => await card.locator(".mk-footer").getByRole("button", { name: "Verify", exact: true }).isEnabled(),
        "Verification reloads after saving its last required phase report");
      await card.locator(".mk-footer").getByRole("button", { name: "Verify", exact: true }).click();
      await card.waitFor({ state: "detached" });
      assert.equal(fixture.tasks().length, 0);
      assert.equal(fixture.phasePosts.length, 1);
      assert.equal(state.posts.length, 1);
      assert.equal(state.profile.status, "compliance_verification");
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

if (require.main === module) (async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    if (process.env.REPORT_HISTORY_SCOPE !== "verification") {
      if (process.env.REPORT_HISTORY_SCOPE !== "remaining") await historyChecks(browser, pdf, "manager");
      await historyChecks(browser, pdf, "officer", "dark", true);
      await decisionChecks(browser, pdf);
      await notificationChecks(browser, pdf);
    }
    await verificationTaskChecks(browser, pdf);
    const filename = process.env.REPORT_HISTORY_SCOPE ? `${process.env.REPORT_HISTORY_SCOPE}-results.json` : "results.json";
    fs.writeFileSync(path.join(OUT, filename), JSON.stringify({ groups: checks.length, checks, fixturesOnly: true }, null, 2));
    console.log(`Passed ${checks.length} onboarding report history/browser groups; every API intercepted.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
