// Actual dashboard readers and alerts, using invented intercepted API fixtures.
// Requires an isolated localhost preview (the imported harness rejects port 3000).
// NODE_PATH=/tmp/cosmosis-browser-tools/node_modules BASE=http://localhost:3101 node scripts/check-dashboard-readers-browser.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");
const { harness, samplePdf, eventually } = require("./check-onboarding-verification-browser.cjs");
const { attachReportFixture } = require("./check-onboarding-report-history-browser.cjs");
const OUT = process.env.DASHBOARD_READERS_OUT || "/tmp/cosmosis-dashboard-readers-browser";
fs.mkdirSync(OUT, { recursive: true });
const checks = [];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
async function check(name, run) { await run(); checks.push(name); console.log(`ok ${checks.length} - ${name}`); }
const when = "2026-12-30T09:00:00.000Z";
function notification(index, profileId) {
  const types = ["prerequisite_reviewed", "phase_started", "subsection_completed", "document_uploaded", "onboarding_amended", "compliance_approval", "compliance_under_review", "im_access_changed", "team_member_added", "team_lead_assigned", "team_removed", "team_updated"];
  const type = types[index % types.length], eventId = `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
  return { id: `internal:${type}:${eventId}`, key: `internal:${type}:${eventId}`, eventType: "internal", type,
    profileId: type.startsWith("team_") || type === "im_access_changed" ? null : profileId,
    clientName: type.startsWith("team_") || type === "im_access_changed" ? "" : `Invented Reader Client ${index + 1}`,
    actorName: "Invented Compliance Officer", actorRole: "supervisor", eventDate: new Date(Date.parse(when) + index * 1000).toISOString(),
    details: { prerequisite: "charges", phase: 1, phaseName: "Personal Details", section: 0, sectionTitle: "Personal information",
      documentName: `Invented passport ${index + 1}.pdf`, category: "Identity", teamName: `Invented Growth Team ${index + 1}`,
      changes: [{ permission: "downloadData", enabled: false }, { permission: "addClients", enabled: true }] },
    ...(["compliance_approval", "compliance_under_review"].includes(type) ? { reportId: `fixture-${type}`, remarks: "Original invented decision remarks. ".repeat(100) + "End of full original remarks." } : {}),
  };
}
async function navigate(page, name) {
  const item = page.locator(".menu-options:not(.menu-group-header)").filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).first();
  if (!(await item.isVisible())) await page.getByRole("button", { name: "Open navigation", exact: true }).click();
  await item.click();
  await page.locator('.dashboard-content-stage[data-loading="false"]').waitFor();
}
async function unlock(card, value = "1234") {
  const pad = card.locator("[data-passkey-pad]");
  await pad.waitFor();
  for (const digit of value) await pad.getByRole("button", { name: digit, exact: true }).click();
  await pad.press("Enter");
}
async function withinViewport(target) {
  const bounds = await target.evaluate(element => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: innerWidth, height: innerHeight, scroll: element.scrollWidth, client: element.clientWidth }; });
  assert(bounds.left >= -1 && bounds.right <= bounds.width + 1 && bounds.top >= -1 && bounds.bottom <= bounds.height + 1, "Reader fits the viewport");
  assert(bounds.scroll <= bounds.client + 1, "Reader has no horizontal overflow");
}
async function run(browser, pdf, kind, mobile) {
  const h = await harness(browser, pdf, kind, { theme: mobile ? "dark" : "light", mobile });
  const { page, context, state } = h;
  await attachReportFixture(h, { completed: true });
  state.actor.imPermissions = { submittedInformation: true, submittedDocuments: true, downloadData: true, addClients: true };
  const fixture = { notifications: Array.from({ length: 12 }, (_, i) => notification(i, String(state.profile._id))), reads: new Map(),
    feedReads: 0, readFailure: false, infoReads: 0, documentReads: 0, verifyKeys: [], defaultKey: false, infoFailure: false, documentsFailure: false };
  await context.route("**/api/notifications", route => { fixture.feedReads += 1; return json(route, { clients: [], notifications: fixture.notifications,
    pendingPhaseReports: [], reads: [...fixture.reads.values()], serverTime: when }); });
  await context.route("**/api/notification-reads", route => {
    if (route.request().method() === "GET") return json(route, { reads: [...fixture.reads.values()] });
    const body = route.request().postDataJSON();
    const event = fixture.notifications.find(event => event.key === body.eventId);
    assert(event, "Receipt identifies an invented event");
    assert.equal(body.profileId, event.profileId); assert.equal(body.eventType, "internal"); assert.equal(body.eventDate, event.eventDate);
    if (fixture.readFailure) return json(route, { error: "Invented temporary read failure" }, 503);
    const read = { key: event.key, readAt: when }; fixture.reads.set(event.key, read); return json(route, { read });
  });
  await context.route("**/api/me/passkeys", route => json(route, { sections: { information: { isDefault: fixture.defaultKey }, documents: { isDefault: fixture.defaultKey } } }));
  await context.route("**/api/me/passkeys/verify", route => {
    const body = route.request().postDataJSON(); fixture.verifyKeys.push(body);
    return body.passKey === "1234" ? json(route, { success: true }) : json(route, { error: "Incorrect pass key" }, 401);
  });
  await context.route("**/api/client-onboarding?*", route => {
    fixture.infoReads += 1;
    return fixture.infoFailure ? json(route, { error: "Invented information unavailable. Please try again." }, 503) : json(route, state.details());
  });
  await context.route("**/api/client-documents", route => {
    fixture.documentReads += 1;
    return fixture.documentsFailure ? json(route, { error: "Invented documents unavailable. Please try again." }, 503) : json(route, { clients: [
      { ...state.dto(), documents: state.dto().documents },
      { profileId: "ffffffffffffffffffffffff", fullName: "Different invented client", documents: [{ id: "other", name: "Other client's document", url: "/must-not-request-other-client" }] },
    ] });
  });
  // Keep an eligible active row on Reports alongside the completed Records client.
  await context.route("**/api/client-reports", route => json(route, { clients: [{ ...state.dto(), status: "ongoing", onboarding: { status: "in_progress", progress: 50, currentStep: 3 }, reportCount: 1 }], serverTime: when }));
  const label = `${kind}/${mobile ? "mobile-dark" : "desktop-light"}`;
  const card = page.locator(".onboarding-portfolio-overlay .mk-card"), detail = card.locator("[data-portfolio-detail]");
  const section = name => card.locator(`[data-portfolio-section="${name}"]`);
  const portfolioItems = name => card.locator(`[data-portfolio-item^="${name}:"]`);
  const inbox = page.locator(".notifications-reader-page"), notificationItems = inbox.locator("button[data-notification-key]");
  const notificationDetail = inbox.locator(".notification-reader-detail");
  const refresh = async () => { const before = fixture.feedReads; await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await eventually(() => Promise.resolve(fixture.feedReads > before), "Notification feed refreshes on focus"); };
  try {
    await h.go("reports");
    await check(`${label}: Reports retains existing actions without Onboarding history`, async () => {
      await page.locator('.client-reports-table [data-report-mode="history"]').waitFor();
      assert.equal(await page.getByRole("button", { name: "Onboarding history", exact: true }).count(), 0);
      assert(await page.locator('.client-reports-table [data-report-mode="latest"]').isVisible());
      assert.equal(await page.locator('.client-reports-table [data-report-mode="generate"]').count(), kind === "manager" ? 1 : 0);
    });
    await h.go("records");
    await page.locator("[data-portfolio-client]").click();
    await check(`${label}: Portfolio uses one reader with ordered sections and original reports`, async () => {
      await portfolioItems("reports").first().waitFor();
      assert.deepEqual(await card.locator("[data-portfolio-section]").evaluateAll(elements => elements.map(element => element.dataset.portfolioSection)), ["information", "documents", "reports"]);
      assert.equal(await page.locator(".mk-card").count(), 1);
      assert((await detail.innerText()).includes("Initial Investment Manager assessment"));
      await portfolioItems("reports").first().press("End");
      assert.equal(await portfolioItems("reports").last().getAttribute("aria-pressed"), "true");
      assert((await detail.innerText()).includes(state.dto().finalReport.remarks));
      await withinViewport(card);
      assert.equal(fixture.infoReads, 0); assert.equal(fixture.documentReads, 0);
      await detail.getByRole("button", { name: "Original report documents", exact: true }).click();
      await card.locator("[data-passkey-pad]").waitFor();
      assert.equal(fixture.verifyKeys.length, 0, "Original report documents require section pass keys");
      assert.equal(fixture.documentReads, 0);
      await detail.getByRole("button", { name: "Cancel", exact: true }).click();
      await portfolioItems("reports").last().waitFor();
    });
    await check(`${label}: separate Information pass key blocks protected reads and retries failures`, async () => {
      await section("information").click(); await unlock(card, "1111");
      await detail.getByText("Incorrect pass key", { exact: true }).waitFor();
      assert.equal(fixture.infoReads, 0); assert.equal(fixture.documentReads, 0);
      fixture.infoFailure = true;
      await unlock(card); await detail.getByRole("button", { name: "Retry", exact: true }).waitFor();
      fixture.infoFailure = false;
      await detail.getByRole("button", { name: "Retry", exact: true }).click();
      await portfolioItems("information").first().waitFor();
      assert((await detail.innerText()).length > 100);
      assert.equal(fixture.verifyKeys.at(-1).section, "information");
      assert.equal(fixture.documentReads, 0);
      await portfolioItems("information").first().press("ArrowDown");
      assert.equal(await portfolioItems("information").nth(1).getAttribute("aria-pressed"), "true");
    });
    await check(`${label}: Documents unlock independently and switch in the same preview`, async () => {
      await section("documents").click(); await card.locator("[data-passkey-pad]").waitFor();
      assert.equal(fixture.documentReads, 0);
      fixture.documentsFailure = true; await unlock(card);
      await detail.getByRole("button", { name: "Retry", exact: true }).waitFor();
      fixture.documentsFailure = false; await detail.getByRole("button", { name: "Retry", exact: true }).click();
      await portfolioItems("documents").first().waitFor();
      assert.equal(fixture.verifyKeys.at(-1).section, "documents");
      assert.equal(await card.getByText("Other client's document", { exact: true }).count(), 0);
      await portfolioItems("documents").filter({ hasText: "Fixture address.txt" }).first().click();
      await detail.getByText("Invented supporting document contents for verification review.", { exact: true }).waitFor();
      assert.equal(await page.locator(".mk-card").count(), 1);
      await section("reports").click(); await portfolioItems("reports").first().waitFor();
      const search = card.getByRole("searchbox", { name: "Search portfolio", exact: true });
      await search.fill("impossible invented search"); await card.getByText("No portfolio items match your search.", { exact: true }).waitFor();
      await search.fill(""); await portfolioItems("reports").first().press("Home");
      assert.equal(await portfolioItems("reports").first().getAttribute("aria-pressed"), "true");
      await page.screenshot({ path: `${OUT}/${kind}-${mobile ? "mobile-dark" : "desktop-light"}-portfolio.png`, fullPage: true });
    });
    await check(`${label}: original report documents remain inside Portfolio with report-bound item identities`, async () => {
      await portfolioItems("reports").last().click();
      await detail.getByRole("button", { name: "Original report documents", exact: true }).click();
      await portfolioItems("documents").first().waitFor();
      const reportId = state.dto().finalReport.id;
      assert((await portfolioItems("documents").first().getAttribute("data-portfolio-item")).startsWith(`documents:${reportId}:`));
      assert.equal(await page.locator(".mk-card").count(), 1);
      await section("reports").click();
    });
    if (kind === "manager") await check(`${label}: live permissions remove protected previews and require a fresh unlock`, async () => {
      await section("documents").click(); await portfolioItems("documents").filter({ hasText: "Fixture address.txt" }).first().click();
      state.actor.imPermissions.downloadData = false; await refresh();
      await detail.getByText("Downloads are disabled by your Compliance Officer.", { exact: true }).waitFor();
      assert.equal(await card.getByRole("link", { name: "Open Document in New Tab", exact: true }).count(), 0);
      state.actor.imPermissions.submittedDocuments = false; await refresh();
      await detail.getByText("Access restricted", { exact: true }).waitFor();
      assert.equal(await detail.locator("iframe, img, .submitted-documents-text-preview").count(), 0);
      state.actor.imPermissions.submittedDocuments = true; await refresh(); await card.locator("[data-passkey-pad]").waitFor();
      await section("information").click(); await portfolioItems("information").first().waitFor();
      state.actor.imPermissions.submittedInformation = false; await refresh();
      await detail.getByText("Access restricted", { exact: true }).waitFor();
      state.actor.imPermissions.submittedInformation = true; await refresh(); await card.locator("[data-passkey-pad]").waitFor();
    });
    await check(`${label}: closing restores Records and reopening resets section pass keys`, async () => {
      await page.keyboard.press("Escape"); await card.waitFor({ state: "detached" });
      try { await eventually(() => page.locator("[data-portfolio-client]").evaluate(element => document.activeElement === element), "Portfolio restores focus to its Records action"); }
      catch (failure) {
        fs.writeFileSync(`${OUT}/focus-failure.json`, JSON.stringify(await page.evaluate(() => ({ focused: document.activeElement.outerHTML, portfolio: document.querySelector("[data-portfolio-client]").outerHTML, inert: Boolean(document.activeElement.closest("[inert]")) })), null, 2));
        throw failure;
      }
      await page.locator("[data-portfolio-client]").click(); await portfolioItems("reports").first().waitFor();
      await section("information").click(); await card.locator("[data-passkey-pad]").waitFor();
      await page.keyboard.press("Escape"); await card.waitFor({ state: "detached" });
    });
    await navigate(page, "Notifications");
    await check(`${label}: Notifications is a searchable sidebar reader with complete messages`, async () => {
      await notificationItems.nth(11).waitFor();
      assert.equal(await inbox.locator("table").count(), 0);
      assert.equal(await page.locator(".notification-details-overlay").count(), 0);
      const search = inbox.getByRole("searchbox", { name: "Search notifications", exact: true });
      await search.fill("Client registration approved");
      await eventually(() => notificationItems.count().then(count => count === 1), "Notification filters show one matching event");
      await notificationItems.first().click();
      await notificationDetail.getByText(/End of full original remarks\./).waitFor();
      assert((await notificationDetail.innerText()).includes("Original invented decision remarks."));
      await eventually(() => Promise.resolve(fixture.reads.size === 1), "Selection confirms per-account read status");
      await search.fill("");
      await inbox.getByRole("combobox", { name: "Filter notifications by read status", exact: true }).selectOption("read");
      await eventually(() => notificationItems.count().then(count => count === 1), "Notification filters show one matching event");
      await inbox.getByRole("combobox", { name: "Filter notifications by read status", exact: true }).selectOption("all");
      await withinViewport(inbox.locator(".notification-reader"));
    });
    await check(`${label}: read failure retains Unread with Retry in the reader`, async () => {
      fixture.readFailure = true; await inbox.locator("button[data-notification-key].is-unread").first().click();
      const retry = notificationDetail.getByRole("button", { name: "Retry", exact: true }); await retry.waitFor();
      assert.equal(await inbox.locator("button[data-notification-key].is-unread").count(), 11);
      fixture.readFailure = false; await retry.click(); await retry.waitFor({ state: "detached" });
      await eventually(() => Promise.resolve(fixture.reads.size === 2), "Retry saves read status");
      await notificationDetail.evaluate(element => { element.scrollTop = 0; });
      await page.screenshot({ path: `${OUT}/${kind}-${mobile ? "mobile-dark" : "desktop-light"}-notifications.png`, fullPage: true });
    });
    await check(`${label}: notification keyboard selection and pane scrolling remain independent`, async () => {
      await notificationItems.first().press("End");
      assert.equal(await notificationItems.last().getAttribute("aria-pressed"), "true");
      await notificationItems.last().press("ArrowUp");
      assert.equal(await notificationItems.nth(10).getAttribute("aria-pressed"), "true");
      const list = inbox.locator(".notification-reader-list");
      const selectedKey = await notificationDetail.getAttribute("data-notification-detail");
      const listScroll = await list.evaluate(element => element.scrollTop);
      await notificationDetail.evaluate(element => { element.scrollTop = element.scrollHeight; });
      assert.equal(await list.evaluate(element => element.scrollTop), listScroll);
      assert.equal(await notificationDetail.getAttribute("data-notification-detail"), selectedKey);
    });
    await check(`${label}: bell previews navigate to their selected notification and confirm Read`, async () => {
      await navigate(page, "Help");
      await page.locator(".dashboard-header-notifications > button").click();
      const previews = page.locator("[data-notification-preview]");
      await previews.nth(5).waitFor(); assert.equal(await previews.count(), 6);
      await withinViewport(page.locator("#dashboard-notifications-popover"));
      const target = await previews.last().getAttribute("data-notification-preview");
      await previews.last().click();
      await inbox.waitFor(); await eventually(() => notificationDetail.getAttribute("data-notification-detail").then(key => key === target), "Bell opens matching reader detail");
      await eventually(() => Promise.resolve(fixture.reads.has(target)), "Bell selection saves per-account receipt");
    });
    await check(`${label}: global alerts queue at six, alternate colours, dismiss and survive navigation`, async () => {
      await navigate(page, "Help");
      const alerts = page.locator("[data-notification-toast]");
      assert.equal(await alerts.count(), 0, "Initial historical feed does not burst into alerts");
      await page.evaluate(() => {
        window.__toastPeak = 0;
        new MutationObserver(() => { window.__toastPeak = Math.max(window.__toastPeak, document.querySelectorAll("[data-notification-toast]").length); }).observe(document.body, { childList: true, subtree: true });
      });
      fixture.notifications.push(...Array.from({ length: 8 }, (_, i) => notification(i + 12, String(state.profile._id))));
      await refresh(); await alerts.nth(5).waitFor(); assert.equal(await alerts.count(), 6);
      await withinViewport(page.locator(".dashboard-notification-toasts"));
      const anchor = await page.evaluate(() => ({ header: document.querySelector(".dasboard-header-section").getBoundingClientRect().bottom, toast: document.querySelector(".dashboard-notification-toasts").getBoundingClientRect().top }));
      assert(anchor.toast >= anchor.header, "Global alerts sit beneath the header");
      const paints = await alerts.evaluateAll(elements => elements.map(element => getComputedStyle(element).backgroundColor));
      paints.forEach((paint, index) => {
        assert.equal(paint, paints[index % 2], "Visible alerts alternate consistently");
        assert.match(paint, /rgba\(/, "Alerts have translucent backgrounds");
      });
      assert.notEqual(paints[0], paints[1]);
      const toastText = await alerts.first().innerText();
      assert(!toastText.includes("Invented Reader Client") && !toastText.includes("Invented passport"), "Alerts contain title only");
      await navigate(page, "Records"); assert.equal(await alerts.count(), 6, "Alerts persist through dashboard navigation");
      for (let i = 0; i < 3; i += 1) await alerts.first().getByRole("button", { name: /Dismiss notification/ }).click();
      await eventually(() => alerts.count().then(count => count === 5), "Dismissal removes alerts and queued arrivals fill freed slots");
      assert.equal(await page.evaluate(() => window.__toastPeak), 6);
      await page.screenshot({ path: `${OUT}/${kind}-${mobile ? "mobile-dark" : "desktop-light"}-alerts.png`, fullPage: true });
      const target = await alerts.first().getAttribute("data-notification-toast");
      await alerts.first().locator("button").first().click();
      await inbox.waitFor();
      await eventually(() => notificationDetail.getAttribute("data-notification-detail").then(key => key === target), "Alert opens matching reader detail");
    });
    await h.assertClean();
  } finally { await context.close(); }
}
(async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    for (const kind of ["manager", "officer"]) for (const mobile of [false, true]) await run(browser, pdf, kind, mobile);
    fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ groups: checks.length, checks, fixturesOnly: true }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
