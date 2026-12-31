// Actual staff reader with invented, strictly intercepted internal events only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");
const { harness, samplePdf, eventually } = require("./check-onboarding-verification-browser.cjs");
const { attachReportFixture } = require("./check-onboarding-report-history-browser.cjs");
const OUT = process.env.INTERNAL_NOTIFICATIONS_OUT || "/tmp/cosmosis-internal-notifications-browser";
fs.mkdirSync(OUT, { recursive: true });
const checks = [];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
async function check(name, run) { await run(); checks.push(name); console.log(`ok ${checks.length} - ${name}`); }

async function run(browser, pdf, mobile) {
  const h = await harness(browser, pdf, "manager", { theme: mobile ? "dark" : "light", mobile });
  await attachReportFixture(h);
  const { page, context, state } = h;
  const profileId = String(state.profile._id), when = "2026-12-30T09:00:00.000Z";
  const types = ["prerequisite_reviewed", "phase_started", "subsection_completed", "document_uploaded", "onboarding_submitted", "onboarding_amended",
    "compliance_approval", "compliance_under_review", "im_access_changed", "team_member_added", "team_lead_assigned", "team_removed", "team_lead_removed", "team_updated"];
  const events = types.map((type, index) => {
    const eventId = `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
    const clientActivity = ["prerequisite_reviewed", "phase_started", "subsection_completed", "document_uploaded", "onboarding_submitted", "onboarding_amended"].includes(type);
    return { id: `internal:${type}:${eventId}`, key: `internal:${type}:${eventId}`, eventType: "internal", type,
      profileId: type.startsWith("team_") || type === "im_access_changed" ? null : profileId,
      clientName: type.startsWith("team_") || type === "im_access_changed" ? "" : "Invented Notification Client",
      actorName: clientActivity ? "Invented Notification Client" : "Invented Compliance Officer", actorRole: clientActivity ? "client" : "supervisor", eventDate: when,
      details: { prerequisite: "charges", phase: 1, phaseName: "Personal Details", section: 0, sectionTitle: "Personal information",
        documentName: "Invented passport.pdf", category: "Identity", teamName: "Invented Growth Team",
        changes: [{ permission: "downloadData", enabled: false }, { permission: "addClients", enabled: true }] },
      ...(["compliance_approval", "compliance_under_review"].includes(type) ? { reportId: `fixture-${type}`, remarks: "Invented decision remarks retained in full." } : {}),
    };
  });
  const reads = new Set(), requests = [];
  let failRead = false;
  await context.route("**/api/notifications", route => {
    assert.equal(route.request().method(), "GET"); requests.push("GET notifications");
    return json(route, { clients: [], notifications: events, pendingPhaseReports: [], reads: [...reads].map(key => ({ key, readAt: when })) });
  });
  await context.route("**/api/notification-reads", route => {
    assert.equal(route.request().method(), "PATCH", "The reader uses its shared feed for read receipts");
    const body = route.request().postDataJSON(), event = events.find(entry => entry.key === body.eventId);
    assert(event); assert.equal(body.profileId, event.profileId); assert.equal(body.eventType, "internal"); assert.equal(body.eventDate, when);
    if (failRead) return json(route, { error: "Invented temporary read failure" }, 503);
    reads.add(event.key); return json(route, { read: { key: event.key, readAt: when } });
  });
  const reader = page.locator(".notifications-reader-page"), detail = reader.locator(".notification-reader-detail[data-notification-detail]");
  const items = reader.locator(".notification-reader-list [data-notification-key]"), search = reader.locator('input[type="search"]');
  const open = async title => {
    await search.fill(title);
    const item = items.filter({ hasText: title }).first(), key = await item.getAttribute("data-notification-key");
    await item.click();
    await eventually(() => detail.getAttribute("data-notification-detail").then(value => value === key), `Open inline notification ${title}`);
  };
  const assertMetadata = async (entries) => {
    const rows = await detail.locator(".notification-reader-metadata > div").evaluateAll(nodes => nodes.map(node => ({
      label: node.querySelector("dt").textContent.trim(),
      values: node.querySelector("dd").innerText.split("\n").map(value => value.trim()).filter(Boolean),
    })));
    assert.deepEqual(rows, entries.map(([label, ...values]) => ({ label, values })), "Metadata contains only the actual sender, related client and one recipient");
    assert.equal(await detail.locator(".notification-reader-metadata dt").filter({ hasText: /^Dashboard$/ }).count(), 0);
  };
  const label = mobile ? "dark/mobile" : "light/desktop";
  try {
    await h.go("notifications");
    await check(`${label}: all fourteen activity types use a searchable full-page reader with no implicit read`, async () => {
      assert.equal(await items.count(), types.length); assert.equal(reads.size, 0);
      assert.equal(await reader.locator("table").count(), 0); assert.equal(await page.locator(".notification-details-overlay").count(), 0);
      await reader.getByText("Select a notification to read its full message.", { exact: true }).waitFor();
      await search.fill("uploaded"); assert.equal(await items.count(), 1);
      await items.first().locator("time[datetime]").waitFor();
      assert.equal(await items.first().locator(".notification-reader-subject").innerText(), "Invented Notification Client");
      await search.fill("");
      assert(requests.length > 0);
    });
    await check(`${label}: permission notices retain switch details and retry failed reads inline`, async () => {
      failRead = true; await open("IM access changed");
      await detail.getByRole("alert").waitFor();
      assert((await detail.innerText()).includes("Download submitted data: Disabled"));
      assert((await detail.innerText()).includes("Add clients: Enabled"));
      assert.equal(await detail.getByRole("button", { name: "Reports", exact: true }).count(), 0);
      assert.equal(reads.size, 0); assert.equal(await items.first().getAttribute("class").then(value => value.includes("is-unread")), true);
      await detail.getByText("Unread", { exact: true }).waitFor();
      failRead = false; await detail.getByRole("button", { name: "Retry", exact: true }).click();
      await detail.getByText("Read", { exact: true }).waitFor();
      assert.equal(reads.size, 1);
      await assertMetadata([["Sender", "Invented Compliance Officer", "Compliance Officer"],
        ["Recipient", "Fixture Investment Manager", "Investment Manager"]]);
    });
    await check(`${label}: approval details retain original remarks, exact sender/client/recipient metadata and report-history action`, async () => {
      await open("Client registration approved");
      await detail.getByText("Invented decision remarks retained in full.", { exact: true }).waitFor();
      assert(await detail.getByRole("button", { name: "Reports", exact: true }).isVisible());
      await assertMetadata([["Sender", "Invented Compliance Officer", "Compliance Officer"],
        ["Client", "Invented Notification Client"], ["Recipient", "Fixture Investment Manager", "Investment Manager"]]);
      await detail.getByText("Read", { exact: true }).waitFor();
      assert.equal(reads.size, 2, "Same-time events have independent receipts");
    });
    await check(`${label}: profile-free team notices keep durable read status across reload`, async () => {
      await open("Team leader role assigned"); await detail.getByText("Read", { exact: true }).waitFor();
      assert((await detail.innerText()).includes("Invented Growth Team"));
      await assertMetadata([["Sender", "Invented Compliance Officer", "Compliance Officer"],
        ["Recipient", "Fixture Investment Manager", "Investment Manager"]]);
      await h.go("notifications");
      await page.getByRole("combobox", { name: "Filter notifications by read status" }).selectOption("read");
      assert.equal(await items.count(), 3);
      assert.equal(await detail.count(), 0, "Reload leaves the new reader unselected");
      assert.equal(reads.size, 3);
    });
    await check(`${label}: header previews share unread counts, open inline details and offer View all`, async () => {
      const bell = page.locator(".dashboard-header-notifications > button"), menu = page.locator(".dashboard-notification-menu");
      await bell.click();
      await menu.getByText(`Unread notifications: ${types.length - reads.size}`, { exact: true }).waitFor();
      assert.equal(await menu.locator("[data-notification-preview]").count(), 6);
      const target = events.find(event => event.type === "compliance_under_review");
      await menu.locator(`[data-notification-preview="${target.key}"]`).click();
      await eventually(() => detail.getAttribute("data-notification-detail").then(key => key === target.key), "Header preview opens selected inline notification");
      await detail.getByText("Read", { exact: true }).waitFor();
      assert.equal(await menu.count(), 0); assert.equal(await page.locator(".notification-details-overlay").count(), 0);
      await bell.click(); await menu.getByText(`Unread notifications: ${types.length - reads.size}`, { exact: true }).waitFor();
      await menu.getByRole("button", { name: "View all notifications", exact: true }).click();
      assert.equal(await menu.count(), 0); assert(await reader.isVisible());
      await page.getByRole("combobox", { name: "Filter notifications by read status" }).selectOption("all");
      await search.fill("");
    });
    await check(`${label}: field filters, no-match state and keyboard selection preserve independent same-time keys`, async () => {
      await reader.getByRole("combobox", { name: "Filter notifications by field" }).selectOption("title");
      await search.fill("no invented notification can match this"); assert.equal(await items.count(), 0);
      await reader.getByText("No notifications match your filters.", { exact: true }).waitFor();
      await search.fill(""); await reader.getByRole("combobox", { name: "Filter notifications by field" }).selectOption("all");
      const lastKey = await items.last().getAttribute("data-notification-key");
      await items.first().focus(); await page.keyboard.press("End");
      await eventually(() => detail.getAttribute("data-notification-detail").then(key => key === lastKey), "End selects final notification");
      assert(await items.last().evaluate(element => element === document.activeElement));
      await detail.getByText("Read", { exact: true }).waitFor();
      await page.keyboard.press("Home");
      const firstKey = await items.first().getAttribute("data-notification-key");
      await eventually(() => detail.getAttribute("data-notification-detail").then(key => key === firstKey), "Home selects first notification");
      assert(await items.first().evaluate(element => element === document.activeElement));
      assert(reads.has(firstKey)); assert(reads.has(lastKey));
    });
    await check(`${label}: sidebar scrolling, full message and detail panes fit the viewport`, async () => {
      await open("Document uploaded"); await detail.getByText("Read", { exact: true }).waitFor();
      assert((await detail.locator(".notification-reader-message").innerText()).includes("Invented passport.pdf (Identity)"));
      assert((await detail.locator(".notification-reader-details").innerText()).includes("Invented passport.pdf"));
      await search.fill("");
      const geometry = await reader.evaluate(element => {
        const list = element.querySelector(".notification-reader-list"), pane = element.querySelector(".notification-reader-detail"), frame = element.querySelector(".notification-reader");
        const box = frame.getBoundingClientRect(), detailBox = pane.getBoundingClientRect(), listBox = list.getBoundingClientRect();
        return { left: box.left, right: box.right, width: innerWidth, pageWidth: document.documentElement.scrollWidth,
          listScrolls: list.scrollHeight > list.clientHeight, horizontal: detailBox.left >= listBox.right - 1,
          stacked: detailBox.top >= listBox.bottom - 1 };
      });
      assert(geometry.left >= 0 && geometry.right <= geometry.width + 1 && geometry.pageWidth <= geometry.width + 1);
      assert(geometry.listScrolls); assert(mobile ? geometry.stacked : geometry.horizontal);
      await page.screenshot({ path: `${OUT}/${mobile ? "mobile-dark" : "desktop-light"}.png`, fullPage: true });
    });
    await h.assertClean();
  } finally { await context.close(); }
}

(async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try { await run(browser, pdf, false); await run(browser, pdf, true);
    fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ groups: checks.length, checks, fixturesOnly: true }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
