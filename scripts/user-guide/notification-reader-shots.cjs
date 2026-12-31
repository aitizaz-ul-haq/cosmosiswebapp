// Shared staff guide captures of the sidebar inbox and global title alerts.
// The parent harness intercepts every API with invented fixture state.
module.exports = async ({ page, state, shot, menu, retries = false }) => {
  const inbox = page.locator(".notifications-reader-page");
  const reader = inbox.locator(".notification-reader");
  const titles = reader.locator("button[data-notification-key]");
  const detail = reader.locator(".notification-reader-detail");
  const toolbar = inbox.locator(".management-table-toolbar");
  const readFilter = page.getByRole("combobox", { name: "Filter notifications by read status", exact: true });
  const fieldFilter = page.getByRole("combobox", { name: "Filter notifications by field", exact: true });
  const search = page.getByRole("searchbox", { name: "Search notifications", exact: true });
  await titles.first().waitFor();
  if (retries) await shot(page, "notif-list", { include: [reader], pad: 15 });
  await readFilter.selectOption("unread");
  await shot(page, "notif-read-filter", { highlight: [readFilter], include: [toolbar, titles.first()], pad: 30, aspect: 2.2 });
  await readFilter.selectOption("all");
  await fieldFilter.selectOption("title");
  await search.fill("client");
  await shot(page, "notif-search", { highlight: [fieldFilter, search], include: [toolbar, titles.first()], pad: 30, aspect: 2.2 });
  await search.fill(""); await fieldFilter.selectOption("all");
  await shot(page, retries ? "notif-open" : "notif-open-button", { highlight: [titles.first()], include: [reader], pad: 15 });
  await titles.first().click();
  await detail.locator(".notification-reader-message").waitFor();
  await shot(page, "notif-modal", { include: [reader], pad: 15 });
  await shot(page, "notif-close", { highlight: [titles.nth(1)], include: [reader], pad: 15 });
  if (retries) {
    state.notificationReadFailure = true;
    await reader.locator("button[data-notification-key].is-unread").first().click();
    const retryRead = detail.getByRole("button", { name: "Retry", exact: true });
    await retryRead.waitFor();
    await shot(page, "notif-read-retry", { highlight: [retryRead, detail.getByRole("alert")], include: [reader], pad: 15 });
    state.notificationReadFailure = false;
    await retryRead.click();
    await retryRead.waitFor({ state: "detached" });
    await menu(page, "Dashboard"); state.notificationLoadFailure = true;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await menu(page, "Notifications");
    const retryLoad = inbox.getByRole("button", { name: "Retry", exact: true }).first();
    await retryLoad.waitFor();
    await shot(page, "notif-load-retry", { highlight: [retryLoad], include: [inbox], pad: 15 });
    state.notificationLoadFailure = false;
    await retryLoad.click();
    await titles.first().waitFor();
  }
  await menu(page, "Dashboard");
  // A newly arriving event batch demonstrates the six-alert cap and alternating
  // translucent colours; initial historical fixtures intentionally stay quiet.
  state.notificationEvents = ["team_member_added", "team_lead_assigned", "team_removed", "im_access_changed", "team_updated", "document_uploaded"].map((type, index) => {
    const eventId = `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
    return { id: `internal:${type}:${eventId}`, key: `internal:${type}:${eventId}`, eventType: "internal", type,
      profileId: type === "document_uploaded" ? state.clients[0].profileId : null,
      clientName: type === "document_uploaded" ? state.clients[0].fullName : "", actorName: type === "document_uploaded" ? state.clients[0].fullName : "Example Compliance Officer",
      actorRole: type === "document_uploaded" ? "client" : "supervisor",
      eventDate: new Date().toISOString(), details: { teamName: "Example Client Team", documentName: "Example identity.pdf", category: "Identity",
        changes: [{ permission: "downloadData", enabled: true }] } };
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const alerts = page.locator("[data-notification-toast]");
  await alerts.nth(5).waitFor();
  await shot(page, "notif-alerts", { include: [page.locator(".dashboard-header-actions"), alerts.first(), alerts.last()], pad: 25, aspect: 1.4 });
};
