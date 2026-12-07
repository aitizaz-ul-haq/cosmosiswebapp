// Dashboard, navigation and overview guide screenshots, using invented RM data only.
module.exports = async (h) => {
  const { page, state, shot, sidebarShot, menu, modal, footerButton, closeModal, row,
    rowAction, searchInput, filterBar, shotPagination, section, VIEW } = h;
  const goHome = async () => menu(page, "Dashboard");
  const panel = (title) => page.locator(".dsh-panel").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).first();
  await section("dashboard", async () => {
    await goHome();
    await sidebarShot(page, "dash-sidebar", "Dashboard");
    const stats = page.locator(".dsh-stats");
    await shot(page, "dash-cards", { highlight: [stats], include: [stats], pad: 30, aspect: 2.4 });
    await shot(page, "dash-cards-detail", { highlight: [page.locator(".dsh-stat").nth(0), page.locator(".dsh-stat").nth(3)], include: [stats], pad: 30, aspect: 2.4 });
    const progress = panel("Client Onboarding Progress");
    await shot(page, "dash-progress", { highlight: [progress], include: [progress], pad: 30 });
    await progress.locator("select").selectOption("completed"); await page.waitForTimeout(500);
    await shot(page, "dash-progress-filter", { highlight: [progress.locator("select")], include: [progress], pad: 30 });
    await progress.locator("select").selectOption("all");
    for (const [name, title] of [["dash-notifications", "Recent Notifications"], ["dash-activity", "Recent Client Activity"], ["dash-latest", "Latest Submissions"]]) {
      const target = panel(title);
      await target.scrollIntoViewIfNeeded();
      await shot(page, name, { highlight: [target], include: [target], pad: 25, aspect: 2 });
    }
    await page.locator(".management-table-heading, .dsh-hero").first().scrollIntoViewIfNeeded();
    const upcoming = panel("Upcoming Scheduled Clients");
    await shot(page, "dash-upcoming", { highlight: [upcoming], include: [upcoming], pad: 30 });
    await shot(page, "dash-upcoming-viewall", { highlight: [upcoming.locator(".dsh-text-action")], include: [upcoming], pad: 30 });
  });


  await section("topbar", async () => {
    await goHome();
    const search = page.locator(".dashboard-header-search-input");
    const searchBox = await search.boundingBox();
    await shot(page, "top-search", { highlight: [search], include: [{ x: searchBox.x, y: 0, width: searchBox.width, height: 200 }], pad: 40, aspect: 2.2 });
    await search.fill("report"); await page.waitForTimeout(400);
    const results = page.locator(".dashboard-header-search-results");
    await shot(page, "top-search-result", { highlight: [results], include: [search, results], pad: 80, aspect: 2.2 });
    await search.fill(""); await page.mouse.click(900, 600);
    const bell = page.locator(".dashboard-header-icon-button[aria-label^='Notifications']");
    const theme = page.locator(".dashboard-header-icon-button[aria-label^='Appearance']");
    const flag = page.locator(".dashboard-header-icon-button[aria-label^='Language']");
    const gear = page.locator(".dashboard-header-icon-button[aria-label='Settings']");
    const account = page.locator(".dashboard-account-trigger").last();
    const icons = [bell, theme, flag, gear];
    for (const [name, target] of [["top-icons-bell", bell], ["top-icons-theme", theme], ["top-icons-flag", flag], ["top-icons-gear", gear]]) {
      await shot(page, name, { highlight: [target], include: [...icons, account], pad: 50, aspect: 2.4 });
    }
    await bell.click(); await page.waitForTimeout(300);
    await shot(page, "top-notifications-open", { highlight: [page.locator(".dashboard-notifications-link")], include: [bell, page.locator("#dashboard-notifications-popover")], pad: 55 });
    await page.keyboard.press("Escape");
    await shot(page, "account-menu", { highlight: [account], include: [...icons, account], pad: 60, aspect: 2.4 });
    await account.click(); await page.waitForTimeout(500);
    const dropdown = page.locator(".dashboard-account-dropdown");
    await shot(page, "account-menu-open", { highlight: [dropdown], include: [account, dropdown], pad: 90, aspect: 1.5 });
    await shot(page, "account-logout", { highlight: [dropdown.getByRole("button", { name: /Log Out/ })], include: [account, dropdown], pad: 90, aspect: 1.5 });
    await page.keyboard.press("Escape");
    const toggleButton = page.locator(".dashboard-sidebar-toggle");
    await shot(page, "sidebar-collapse", { highlight: [toggleButton], include: [{ x: 0, y: 0, width: 262, height: 260 }], pad: 0, aspect: 1.04 });
    await toggleButton.click(); await page.waitForTimeout(700);
    await shot(page, "sidebar-collapsed", { highlight: [toggleButton], include: [{ x: 0, y: 0, width: 160, height: 260 }], pad: 40, aspect: 1.04 });
    await toggleButton.click(); await page.waitForTimeout(500);
    const group = page.locator(".menu-group-header").filter({ hasText: "Management" });
    await group.click(); await page.waitForTimeout(500);
    await shot(page, "sidebar-groups", { highlight: [group], include: [page.locator(".menu-group").first()], pad: 25, aspect: 1.3 });
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
    await page.getByRole("button", { name: "Open navigation", exact: true }).click(); await page.waitForTimeout(400);
    await shot(page, "sidebar-mobile", { include: [{ x: 0, y: 0, width: 390, height: 844 }], pad: 0, aspect: 390 / 844 });
    await page.keyboard.press("Escape");
    await page.setViewportSize(VIEW); await page.waitForTimeout(500);
  });


  await section("onboarding", async () => {
    await goHome();
    await sidebarShot(page, "onb-sidebar", "Onboarding Status");
    await menu(page, "Onboarding Status");
    const controls = [page.locator("select").nth(0), page.locator("select").nth(1), searchInput()];
    await shot(page, "onb-filters", { highlight: [controls[0], controls[1]], include: controls, pad: 50, aspect: 2.2 });
    await searchInput().fill("Isabella"); await page.waitForTimeout(500);
    await shot(page, "onb-search", { highlight: controls, include: controls, pad: 50, aspect: 2.2 });
    await searchInput().fill(""); await page.waitForTimeout(400);
    const first = page.locator(".onbs-list").locator(":scope > *").first();
    const detailsButton = first.getByRole("button", { name: /Details/ });
    const firstBox = await first.boundingBox();
    const rightEnd = { x: firstBox.x + firstBox.width - 900, y: firstBox.y, width: 900, height: firstBox.height };
    await shot(page, "onb-details-button", { highlight: [detailsButton], include: [rightEnd], pad: 30, aspect: 2.2 });
    // The status menu sits on collapsed rows only.
    const statusButton = first.getByRole("button", { name: /Change status/ });
    await shot(page, "onb-status-menu", { highlight: [statusButton], include: [rightEnd], pad: 30, aspect: 2.2 });
    await statusButton.click(); await page.waitForTimeout(500);
    const statusList = first.locator(".onbs-status-list");
    await shot(page, "onb-status-options", { highlight: [statusList], include: [statusButton, statusList], pad: 120 });
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    await shotPagination("onb-pagination");
    await detailsButton.scrollIntoViewIfNeeded();
    await detailsButton.click(); await page.waitForTimeout(1500);
    await shot(page, "onb-timeline", { highlight: [first], include: [first], pad: 15, aspect: 2.4 });
    const topLeft = { x: firstBox.x, y: firstBox.y, width: 1000, height: 330 };
    await first.locator(".onbs-tab", { hasText: "Client Details" }).click(); await page.waitForTimeout(700);
    await shot(page, "onb-client-tab", { highlight: [first.locator(".onbs-tab", { hasText: "Client Details" })], include: [{ ...topLeft, height: 420 }], pad: 10, aspect: 1.9 });
    for (const [name, buttonName] of [["onb-email", "Email Client"], ["onb-report-disabled", "Report Compliance Officer"], ["onb-collapse", "Collapse"]]) {
      const target = first.getByRole("button", { name: new RegExp(buttonName) }).first();
      await target.scrollIntoViewIfNeeded();
      await shot(page, name, { highlight: [target], include: [first.locator(".onbs-item")], pad: 25, aspect: 2.4 });
    }
    const remarksTab = first.locator(".onbs-tab").filter({ hasText: "Remarks" });
    await remarksTab.click(); await page.waitForTimeout(500);
    const remarks = first.locator(".onbs-remarks-panel");
    await remarks.scrollIntoViewIfNeeded();
    await shot(page, "onb-remarks-tab", { highlight: [remarksTab], include: [remarksTab, remarks], pad: 35, aspect: 2 });
    await remarks.getByRole("button", { name: "Read more", exact: true }).click(); await page.waitForTimeout(500);
    await shot(page, "onb-remarks-expanded", { highlight: [remarks], include: [remarks], pad: 35, aspect: 2 });

  });


  await section("reports", async () => {
    await goHome();
    await sidebarShot(page, "reports-sidebar", "Report");
    await menu(page, "Report");
    await shot(page, "reports-field", { highlight: [filterBar()[0]], include: filterBar(), pad: 50, aspect: 2.2 });
    await shot(page, "reports-search", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    const head = page.locator("thead").first();
    const headBox = await head.boundingBox();
    const selectBox = await filterBar()[0].boundingBox();
    await shot(page, "reports-table", { highlight: [head], include: [{ x: headBox.x, y: selectBox.y - 10, width: 950, height: headBox.y + headBox.height - selectBox.y + 70 }], pad: 20, aspect: 2.2, exact: true });
  });


  await section("teams", async () => {
    await goHome();
    await sidebarShot(page, "teams-sidebar", "Team");
    await menu(page, "Team");
    await shot(page, "teams-list", { highlight: [page.locator("tbody")], include: [page.locator("thead"), page.locator("tbody")], pad: 20, aspect: 3 });
    await shot(page, "teams-note", { include: [page.locator(".management-table-heading"), page.locator("tbody")], pad: 20, aspect: 2.2 });
    await shot(page, "teams-field", { highlight: [filterBar()[0]], include: filterBar(), pad: 50, aspect: 2.2 });
    await searchInput().fill("Private Wealth"); await page.waitForTimeout(600);
    await shot(page, "teams-search", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    await searchInput().fill(""); await page.waitForTimeout(300);
    await shotPagination("teams-pagination");
    state.teams = [];
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(500);
    await goHome();
    const management = page.locator(".menu-group-header").filter({ hasText: "Management" });
    await management.click(); await page.waitForTimeout(400);
    await shot(page, "teams-missing", { highlight: [management], include: [page.locator(".menu-group").first()], pad: 35, aspect: 1.3 });
  });


  await section("attachments", async () => {
    await goHome();
    await sidebarShot(page, "attach-sidebar", "Attachments");
    await menu(page, "Attachments");
    const empty = page.locator(".im-attachments-empty");
    await shot(page, "attach-page", { highlight: [empty], include: [page.locator(".management-table-heading"), empty], pad: 40, aspect: 2 });
  });


  await section("notifications", async () => {
    await goHome();
    await sidebarShot(page, "notif-sidebar", "Notifications");
    await menu(page, "Notifications");
    const table = page.locator(".notifications-table-page");
    const toolbar = table.locator(".management-table-toolbar");
    const readFilter = page.getByRole("combobox", { name: "Filter notifications by read status", exact: true });
    const fieldFilter = page.getByRole("combobox", { name: "Filter notifications by field", exact: true });
    const notificationSearch = page.getByRole("searchbox", { name: "Search notifications", exact: true });
    await shot(page, "notif-list", { highlight: [table.locator("thead")], include: [table.locator(".management-table-heading"), toolbar, table.locator("tbody tr").first(), table.locator("tbody tr").nth(3)], pad: 25, aspect: 2.2 });
    await shotPagination("notif-pagination");
    await toolbar.scrollIntoViewIfNeeded();
    await readFilter.selectOption("unread"); await page.waitForTimeout(400);
    await shot(page, "notif-read-filter", { highlight: [readFilter], include: [toolbar], pad: 35, aspect: 2.2 });
    await readFilter.selectOption("all");
    await fieldFilter.selectOption("description");
    await notificationSearch.fill("Isabella"); await page.waitForTimeout(400);
    await shot(page, "notif-search", { highlight: [fieldFilter, notificationSearch], include: [toolbar, table.locator("tbody tr").first()], pad: 35, aspect: 2.2 });
    await notificationSearch.fill(""); await fieldFilter.selectOption("all"); await page.waitForTimeout(400);
    const open = table.locator("[data-notification-key]").first();
    await shot(page, "notif-open", { highlight: [open], include: [table.locator("tbody tr").first(), table.locator("thead")], pad: 30, aspect: 2.4 });
    await open.click(); await page.waitForTimeout(600);
    await shot(page, "notif-modal", { include: [modal(page)], pad: 12 });
    await shot(page, "notif-close", { highlight: [footerButton(page, /^Close$/)], include: [modal(page)], pad: 12 });
    await closeModal();
    state.notificationReadFailure = true;
    const unread = table.locator("tbody tr").filter({ has: page.locator(".notifications-title.is-unread") }).first().locator("[data-notification-key]");
    await unread.click();
    const retryRead = modal(page).getByRole("button", { name: "Retry", exact: true });
    await retryRead.waitFor();
    await shot(page, "notif-read-retry", { highlight: [retryRead, modal(page).getByRole("alert")], include: [modal(page)], pad: 15 });
    state.notificationReadFailure = false;
    await retryRead.click(); await page.waitForTimeout(400);
    await closeModal();
    await goHome(); state.notificationLoadFailure = true;
    await menu(page, "Notifications");
    const retryLoad = page.getByRole("button", { name: "Retry", exact: true });
    await retryLoad.waitFor();
    await shot(page, "notif-load-retry", { highlight: [retryLoad], include: [table.locator(".management-table-heading"), toolbar, table.locator(".notifications-load-error")], pad: 25, aspect: 2.2 });
    state.notificationLoadFailure = false;
    await retryLoad.click(); await page.waitForTimeout(1500);
  });


};
