// Generates the User Guide screenshots for the Investment Manager dashboard.
// Usage: like generate-screenshots.cjs but run with ROLE=rm, e.g.
//   NODE_PATH=/tmp/shots/node_modules ROLE=rm BASE=http://localhost:3101 node scripts/user-guide/generate-rm-screenshots.cjs
// Needs a running copy of the app WITHOUT src/middleware.js; lib.cjs mocks every /api/** call (fixtures.cjs, rmMe persona).
// Output: WebP files in public/images/user-guide/rm (override with OUT), named as referenced by rmUserGuideContent.js.
const fs = require("node:fs");
const path = require("node:path");
const { open, menu } = require("./lib.cjs");

const OUT = process.env.OUT || path.join(__dirname, "../../public/images/user-guide/rm");
const sharp = require("sharp");
const VIEW = { width: 1800, height: 1100 };
const RING = "#ff7a1a";
fs.mkdirSync(OUT, { recursive: true });

const toBox = async (target) => (typeof target.boundingBox === "function" ? target.first().boundingBox() : target);
const union = (boxes) => {
  const x0 = Math.min(...boxes.map((b) => b.x)); const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.width)); const y1 = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

// Frames the screenshot around `include` (or the highlighted elements), padded and widened to a 16:10 close-up.
async function shot(page, name, { include, highlight = [], pad = 28, aspect = 1.6, exact = false }) {
  const highlightBoxes = [];
  for (const target of highlight) highlightBoxes.push(await toBox(target));
  const includeBoxes = [];
  for (const target of include || highlight) includeBoxes.push(await toBox(target));
  await page.evaluate(({ boxes, ring }) => {
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    document.querySelectorAll(".__hl").forEach((node) => node.remove());
    for (const b of boxes) {
      const el = document.createElement("div");
      el.className = "__hl";
      el.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;left:${b.x - 5}px;top:${b.y - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;border:3px solid ${ring};border-radius:12px;box-shadow:0 0 0 5px ${ring}33`;
      document.body.appendChild(el);
    }
  }, { boxes: highlightBoxes, ring: RING });
  const base = union([...includeBoxes, ...(exact ? [] : highlightBoxes).map((b) => ({ x: b.x - 8, y: b.y - 8, width: b.width + 16, height: b.height + 16 }))]);
  let w = base.width + pad * 2; let h = base.height + pad * 2;
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  if (w > VIEW.width) { w = VIEW.width; h = w / aspect; }
  if (h > VIEW.height) { h = VIEW.height; w = h * aspect; }
  let x = base.x + base.width / 2 - w / 2; let y = base.y + base.height / 2 - h / 2;
  x = Math.max(0, Math.min(x, VIEW.width - w)); y = Math.max(0, Math.min(y, VIEW.height - h));
  await page.waitForTimeout(250);
  const png = await page.screenshot({ clip: { x, y, width: w, height: h } });
  await sharp(png).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(OUT, `${name}.webp`));
  await page.evaluate(() => document.querySelectorAll(".__hl").forEach((node) => node.remove()));
  console.log("shot", name);
}

const sidebarItem = (page, label) => page.locator(".menu-options:not(.menu-group-header)", { hasText: new RegExp(`^\\s*${label}\\s*$`) }).first();
// Sidebar close-up: the full sidebar width, a few neighbouring items above and below. Opens collapsed dropdowns first.
async function sidebarShot(page, name, label) {
  const item = sidebarItem(page, label);
  if (!(await item.isVisible())) {
    const headers = page.locator(".menu-group-header");
    const count = await headers.count();
    for (let i = 0; i < count && !(await item.isVisible()); i += 1) {
      await headers.nth(i).click();
      await page.waitForTimeout(400);
    }
  }
  await page.waitForTimeout(500);
  const b = await item.boundingBox();
  await shot(page, name, { highlight: [item], include: [{ x: 0, y: Math.max(0, b.y - 100), width: 262, height: b.height + 200 }], pad: 0, aspect: 1.04 });
}
const modal = (page) => page.locator(".mk-card").first();
const footerButton = (page, name) => modal(page).locator(".mk-footer").getByRole("button", { name }).first();

(async () => {
  const { browser, page } = await open(VIEW);
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  const goHome = async () => menu(page, "Dashboard");
  const closeModal = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(500); };
  const row = (text) => page.locator("tbody tr", { hasText: text }).first();
  const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
  const section = async (name, fn) => { if (!ONLY || ONLY.includes(name)) { console.log("== section", name); await fn(); } };

  const filterBar = () => [page.locator("select").first(), page.locator('input[placeholder*="Search"]:not(.dashboard-header-search-input):visible').first()];
  const searchInput = () => filterBar()[1];
  const actionCrop = (r) => [r.locator("td").last(), page.locator("thead th").last()];
  const rowAction = async (name, button, r) => shot(page, name, { highlight: [button], include: actionCrop(r), pad: 120 });
  const deleteFlow = async (prefix, r) => {
    await r.getByRole("button", { name: /Delete/ }).click(); await page.waitForTimeout(700);
    await shot(page, `${prefix}-delete-modal`, { include: [modal(page)], pad: 10 });
    await page.getByPlaceholder("Your password").fill("MyPassword1");
    await shot(page, `${prefix}-delete-password`, { highlight: [page.getByPlaceholder("Your password")], include: [modal(page)], pad: 30 });
    await shot(page, `${prefix}-delete-confirm`, { highlight: [footerButton(page, /Delete/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await closeModal();
  };
  const panel = (title) => page.locator(".dsh-panel").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).first();

  // ---- Dashboard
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
    const upcoming = panel("Upcoming Scheduled Clients");
    await shot(page, "dash-upcoming", { highlight: [upcoming], include: [upcoming], pad: 30 });
    await shot(page, "dash-upcoming-viewall", { highlight: [upcoming.locator(".dsh-text-action")], include: [upcoming], pad: 30 });
  });

  // ---- Top bar and sidebar
  await section("topbar", async () => {
    await goHome();
    const search = page.locator(".dashboard-header-search-input");
    const searchBox = await search.boundingBox();
    await shot(page, "top-search", { highlight: [search], include: [{ x: searchBox.x, y: 0, width: searchBox.width, height: 200 }], pad: 40, aspect: 2.2 });
    await search.fill("teams"); await page.waitForTimeout(400);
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
  });

  // ---- Clients
  await section("clients", async () => {
    await goHome();
    await sidebarShot(page, "clients-sidebar", "Clients");
    await menu(page, "Clients");
    const addButton = page.getByRole("button", { name: /Add Client/ });
    await shot(page, "client-add-button", { highlight: [addButton], include: [addButton, page.locator("thead th").last()], pad: 150 });
    await addButton.click(); await page.waitForTimeout(700);
    await shot(page, "client-add-modal", { include: [modal(page)], pad: 10 });
    await page.getByPlaceholder("Enter full name").fill("Frances Langley");
    await page.getByPlaceholder("Enter email address").fill("frances.langley@example.com");
    await page.getByPlaceholder("Enter phone number").fill("+44 7700 900177");
    await shot(page, "client-add-filled", { highlight: [page.getByPlaceholder("Enter full name"), page.getByPlaceholder("Enter phone number")], include: [modal(page)], pad: 10 });
    await page.getByPlaceholder("Add any relevant remarks about this client...").fill("Referred by an existing client; documents are ready for review.");
    await shot(page, "client-add-remarks", { highlight: [page.getByPlaceholder("Add any relevant remarks about this client...")], include: [modal(page)], pad: 10 });
    await shot(page, "client-add-save", { highlight: [footerButton(page, /^Save$/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await closeModal();

    await shot(page, "client-field", { highlight: [filterBar()[0]], include: filterBar(), pad: 50, aspect: 2.2 });
    await searchInput().fill("Isabella"); await page.waitForTimeout(600);
    await shot(page, "client-search", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    const client = row("Isabella");
    await rowAction("client-edit-button", client.getByRole("button", { name: /Edit/ }), client);
    await client.getByRole("button", { name: /Edit/ }).click(); await page.waitForTimeout(700);
    await shot(page, "client-edit-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await shot(page, "client-edit-save", { highlight: [footerButton(page, /Save Changes/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await closeModal();
    await rowAction("client-info-button", client.getByRole("button", { name: /Info/ }), client);
    await client.getByRole("button", { name: /Info/ }).click(); await page.waitForTimeout(900);
    await shot(page, "client-info-modal", { include: [modal(page)], pad: 10 });
    await closeModal();
    await rowAction("client-email-button", client.getByRole("button", { name: /Email/ }), client);
    await rowAction("client-delete-button", client.getByRole("button", { name: /Delete/ }), client);
    await deleteFlow("client", client);
  });

  // ---- Awaiting Registry
  await section("registry", async () => {
    await goHome();
    await sidebarShot(page, "registry-sidebar", "Awaiting Registry");
    await menu(page, "Awaiting Registry");
    await shot(page, "registry-list", { highlight: [page.locator("tbody")], include: [page.locator("thead"), page.locator("tbody")], pad: 20, aspect: 3 });
    const grace = row("Grace");
    await rowAction("registry-register-button", grace.getByRole("button", { name: /Register/ }), grace);
    await grace.getByRole("button", { name: /Register/ }).click(); await page.waitForTimeout(700);
    await shot(page, "registry-choice-now", { highlight: [modal(page).getByRole("button", { name: /Register now/ })], include: [modal(page)], pad: 10 });
    await shot(page, "registry-choice-schedule", { highlight: [modal(page).getByRole("button", { name: /Schedule onboarding/ })], include: [modal(page)], pad: 10 });
    await modal(page).getByRole("button", { name: /Schedule onboarding/ }).click(); await page.waitForTimeout(1200);
    await shot(page, "registry-schedule-modal", { include: [page.locator(".mk-card").last()], pad: 10 });
    await closeModal(); await closeModal();
    await rowAction("registry-edit-button", grace.getByRole("button", { name: /Edit/ }), grace);
    await rowAction("registry-delete-button", grace.getByRole("button", { name: /Delete/ }), grace);
    await deleteFlow("registry", grace);
  });

  // ---- Scheduled
  await section("scheduled", async () => {
    await goHome();
    await sidebarShot(page, "scheduled-sidebar", "Scheduled");
    await menu(page, "Scheduled");
    const lydia = row("Lydia");
    await rowAction("sched-details-button", lydia.getByRole("button", { name: /Details/ }), lydia);
    await lydia.getByRole("button", { name: /Details/ }).click(); await page.waitForTimeout(1200);
    await shot(page, "sched-details-modal", { include: [modal(page)], pad: 10 });
    await closeModal();
    await rowAction("sched-delete-button", lydia.getByRole("button", { name: /Delete/ }), lydia);
    await deleteFlow("sched", lydia);
  });

  // ---- Onboarding Status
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
    await detailsButton.click(); await page.waitForTimeout(1500);
    await shot(page, "onb-timeline", { highlight: [first], include: [first], pad: 15, aspect: 2.4 });
    const topLeft = { x: firstBox.x, y: firstBox.y, width: 1000, height: 330 };
    await first.locator(".onbs-tab", { hasText: "Client Details" }).click(); await page.waitForTimeout(700);
    await shot(page, "onb-client-tab", { highlight: [first.locator(".onbs-tab", { hasText: "Client Details" })], include: [{ ...topLeft, height: 420 }], pad: 10, aspect: 1.9 });
  });

  // ---- Reports
  await section("reports", async () => {
    await goHome();
    await sidebarShot(page, "reports-sidebar", "Reports");
    await menu(page, "Reports");
    await shot(page, "reports-field", { highlight: [filterBar()[0]], include: filterBar(), pad: 50, aspect: 2.2 });
    await shot(page, "reports-search", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    const head = page.locator("thead").first();
    const headBox = await head.boundingBox();
    const selectBox = await filterBar()[0].boundingBox();
    await shot(page, "reports-table", { highlight: [head], include: [{ x: headBox.x, y: selectBox.y - 10, width: 950, height: headBox.y + headBox.height - selectBox.y + 70 }], pad: 20, aspect: 2.2, exact: true });
  });

  // ---- Teams
  await section("teams", async () => {
    await goHome();
    await sidebarShot(page, "teams-sidebar", "Teams");
    await menu(page, "Teams");
    await shot(page, "teams-list", { highlight: [page.locator("tbody")], include: [page.locator("thead"), page.locator("tbody")], pad: 20, aspect: 3 });
    await shot(page, "teams-note", { include: [page.locator(".management-table-heading"), page.locator("tbody")], pad: 20, aspect: 2.2 });
    await shot(page, "teams-field", { highlight: [filterBar()[0]], include: filterBar(), pad: 50, aspect: 2.2 });
    await searchInput().fill("Private Wealth"); await page.waitForTimeout(600);
    await shot(page, "teams-search", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    await searchInput().fill("");
  });

  // ---- Client Information (pass key)
  await section("information", async () => {
    await goHome();
    await sidebarShot(page, "info-sidebar", "Client Information");
    await menu(page, "Client Information");
    await shot(page, "info-keypad", { include: [modal(page)], pad: 10 });
    for (const d of "0000") await page.locator(".pk-pad button", { hasText: new RegExp(`^${d}$`) }).first().click();
    await shot(page, "info-keypad-typed", { highlight: [page.locator(".pk-slots, .pk-display").first()], include: [modal(page)], pad: 10 });
    const enter = footerButton(page, /^Enter$/);
    await shot(page, "info-keypad-enter", { highlight: [enter], include: [modal(page)], pad: 10 });
    await enter.click(); await page.waitForTimeout(2500);
    await shot(page, "info-list", { highlight: [page.locator("tbody tr, .sub-acc").first()], include: [page.locator(".management-filter-search, .sub-toolbar").first(), page.locator("tbody tr, .sub-acc").first()], pad: 50 });
    const acc = page.locator(".sub-acc").first();
    const headBox = await acc.locator(".sub-acc-head").boundingBox();
    const leftPart = { x: headBox.x, y: headBox.y - 10, width: 900, height: headBox.height + 20 };
    await shot(page, "info-expand", { highlight: [acc.locator(".sub-acc-toggle")], include: [leftPart], pad: 40, aspect: 2.4 });
    await acc.locator(".sub-acc-toggle").click(); await page.waitForTimeout(1200);
    const phasesBox = await acc.locator(".sub-acc-card").boundingBox();
    await shot(page, "info-phases", { highlight: [acc.locator(".sub-acc-card")], include: [{ x: phasesBox.x, y: phasesBox.y, width: 1000, height: phasesBox.height }], pad: 15, aspect: 2.4, exact: true });
    const viewPhase = acc.locator(".sub-phase").first().getByRole("button", { name: /View/ });
    const cardBox = await acc.locator(".sub-acc-card").boundingBox();
    const rightPart = { x: cardBox.x + cardBox.width - 800, y: cardBox.y, width: 800, height: cardBox.height };
    await shot(page, "info-view-button", { highlight: [viewPhase], include: [rightPart], pad: 30, aspect: 2.2 });
    await viewPhase.click(); await page.waitForTimeout(1500);
    await shot(page, "info-view-modal", { include: [modal(page)], pad: 10 });
    await closeModal();
  });

  // ---- Client Documents (pass key)
  await section("documents", async () => {
    await goHome();
    await sidebarShot(page, "docs-sidebar", "Client Documents");
    await menu(page, "Client Documents");
    await shot(page, "docs-keypad", { include: [modal(page)], pad: 10 });
    for (const d of "0000") await page.locator(".pk-pad button", { hasText: new RegExp(`^${d}$`) }).first().click();
    await shot(page, "docs-keypad-typed", { highlight: [page.locator(".pk-slots, .pk-display").first()], include: [modal(page)], pad: 10 });
    await shot(page, "docs-keypad-enter", { highlight: [footerButton(page, /^Enter$/)], include: [modal(page)], pad: 10 });
    await footerButton(page, /^Enter$/).click(); await page.waitForTimeout(2500);
    await shot(page, "docs-list", { highlight: [page.locator("tbody")], include: [page.locator("thead"), page.locator("tbody")], pad: 20, aspect: 3.4 });
    const review = row("Isabella").getByRole("button", { name: /Review/ });
    await rowAction("docs-review-button", review, row("Isabella"));
    await review.click(); await page.waitForTimeout(1200);
    await shot(page, "docs-review-modal", { include: [modal(page)], pad: 10 });
    const radios = page.locator("input[name=submittedDocument]");
    await radios.nth(1).check({ force: true }); await page.waitForTimeout(400);
    await shot(page, "docs-select", { highlight: [radios.nth(1).locator("xpath=ancestor::*[self::label or self::li or self::div][1]")], include: [modal(page)], pad: 10 });
    await shot(page, "docs-viewdoc", { highlight: [footerButton(page, /View Doc/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await footerButton(page, /View Doc/).click(); await page.waitForTimeout(2000);
    const viewer = page.locator(".mk-card").last();
    await shot(page, "docs-viewer", { include: [viewer], pad: 10 });
    await shot(page, "docs-back", { highlight: [viewer.locator(".mk-footer").getByRole("button", { name: /Back to Documents/ })], include: [viewer.locator(".mk-footer")], pad: 60 });
    await viewer.locator(".mk-footer").getByRole("button", { name: /Back to Documents/ }).click(); await page.waitForTimeout(800);
    await closeModal();
  });

  // ---- Attachments
  await section("attachments", async () => {
    await goHome();
    await sidebarShot(page, "attach-sidebar", "Attachments");
    await menu(page, "Attachments");
    const empty = page.locator(".im-attachments-empty");
    await shot(page, "attach-page", { highlight: [empty], include: [page.locator(".management-table-heading"), empty], pad: 40, aspect: 2 });
  });

  // ---- Notifications
  await section("notifications", async () => {
    await goHome();
    await sidebarShot(page, "notif-sidebar", "Notifications");
    await menu(page, "Notifications");
    const list = page.locator(".dsh-notification-list");
    const listBox = await list.boundingBox();
    await shot(page, "notif-list", { highlight: [list], include: [{ x: listBox.x, y: listBox.y, width: listBox.width, height: Math.min(listBox.height, 460) }], pad: 25, aspect: 2, exact: true });
    const chevron = list.locator(".dsh-chevron").first();
    const rowBox = await list.locator(".dsh-list-row").first().boundingBox();
    await shot(page, "notif-open", { highlight: [chevron], include: [{ x: rowBox.x + rowBox.width - 900, y: rowBox.y - 20, width: 900, height: rowBox.height + 40 }], pad: 30, aspect: 2.4 });
  });

  // ---- Settings
  await section("settings", async () => {
    await goHome();
    await sidebarShot(page, "settings-sidebar", "Settings");
    await menu(page, "Settings");
    const toggleOf = (label) => page.locator(".settings-accordion-toggle", { hasText: label }).first();
    const summary = page.locator(".settings-summary-row");
    const summaryBox = await summary.boundingBox();
    await shot(page, "settings-cards", { highlight: [summary], include: [{ x: summaryBox.x, y: summaryBox.y, width: 950, height: summaryBox.height }], pad: 40, aspect: 2.4, exact: true });

    await shot(page, "settings-personal", { highlight: [toggleOf("Personal Information")], include: [toggleOf("Language"), toggleOf("Personal Information"), toggleOf("Company Information")], pad: 60 });
    await toggleOf("Personal Information").click(); await page.waitForTimeout(900);
    const personal = page.locator(".settings-accordion-item[data-section]").filter({ hasText: "Personal Information" }).first();
    const pEdit = personal.getByRole("button", { name: /Edit/ });
    await shot(page, "settings-personal-edit", { highlight: [pEdit], include: [personal], pad: 30 });
    await pEdit.click(); await page.waitForTimeout(900);
    await shot(page, "settings-personal-save", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await closeModal();
    await toggleOf("Personal Information").click(); await page.waitForTimeout(700);

    await shot(page, "settings-password-open", { highlight: [toggleOf("Change Profile Password")], include: [toggleOf("Change Profile Password"), toggleOf("Change Pass Key")], pad: 60 });
    await toggleOf("Change Profile Password").click(); await page.waitForTimeout(900);
    await page.locator("#currentPassword").fill("OldPassw0rd!");
    await page.getByPlaceholder("Enter your new password").first().fill("N3wStr0ng!Pass");
    const pwForm = page.locator("form").filter({ has: page.locator("#currentPassword") }).first();
    await shot(page, "settings-password-filled", { highlight: [page.locator("#currentPassword"), page.getByPlaceholder("Enter your new password").first()], include: [pwForm], pad: 30 });
    await shot(page, "settings-password-save", { highlight: [page.getByRole("button", { name: /^Change Password$/ })], include: [pwForm], pad: 30 });
    await toggleOf("Change Profile Password").click(); await page.waitForTimeout(700);

    await shot(page, "settings-passkey-open", { highlight: [toggleOf("Change Pass Key")], include: [toggleOf("Change Profile Password"), toggleOf("Change Pass Key"), toggleOf("Appearance")], pad: 60 });
    await toggleOf("Change Pass Key").click(); await page.waitForTimeout(900);
    const pk1 = page.locator("form").filter({ hasText: "Pass Key 1" }).first();
    const currentPw = pk1.getByPlaceholder("Enter your current password");
    await currentPw.fill("MyPassword1");
    await pk1.getByPlaceholder("4 digits", { exact: true }).fill("4827");
    await pk1.getByPlaceholder("Repeat 4 digits").fill("4827");
    await shot(page, "settings-passkey-filled", { highlight: [currentPw, pk1.getByPlaceholder("4 digits", { exact: true }), pk1.getByPlaceholder("Repeat 4 digits")], include: [currentPw, pk1.getByPlaceholder("Repeat 4 digits")], pad: 90 });
    const change1 = page.getByRole("button", { name: /Change Pass Key 1/ });
    await shot(page, "settings-passkey-save", { highlight: [change1], include: [currentPw, change1], pad: 80 });
    await toggleOf("Change Pass Key").click(); await page.waitForTimeout(700);

    await shot(page, "settings-appearance", { highlight: [toggleOf("Appearance")], include: [toggleOf("Change Pass Key"), toggleOf("Appearance")], pad: 60 });
    await toggleOf("Appearance").click(); await page.waitForTimeout(900);
    const darkToggle = page.locator(".settings-accordion-panel [role=switch], [role=switch]").first();
    await shot(page, "settings-darkmode", { highlight: [darkToggle], include: [toggleOf("Appearance"), darkToggle], pad: 60 });
    await toggleOf("Appearance").click(); await page.waitForTimeout(700);

    await shot(page, "settings-language", { highlight: [toggleOf("Language")], include: [toggleOf("Language"), toggleOf("Personal Information")], pad: 60 });
    await toggleOf("Language").click(); await page.waitForTimeout(900);
    const picker = page.locator(".settings-language-select");
    await shot(page, "settings-language-box", { highlight: [picker], include: [page.locator(".settings-language")], pad: 50 });
    await picker.locator(".settings-language-trigger").click(); await page.waitForTimeout(600);
    await shot(page, "settings-language-list", { highlight: [page.locator(".settings-language-options")], include: [page.locator(".settings-language"), page.locator(".settings-language-options")], pad: 50 });
    await page.keyboard.press("Escape");
  });

  // ---- Help
  await section("help", async () => {
    await goHome();
    await sidebarShot(page, "help-sidebar", "Help");
    await menu(page, "Help");
    const searchPanel = page.locator(".compliance-help-search-panel");
    const helpInput = page.locator(".compliance-help-search-field input");
    await shot(page, "help-search", { highlight: [searchPanel], include: [searchPanel], pad: 20, aspect: 3.4 });
    await helpInput.fill("password"); await page.waitForTimeout(700);
    const spBox = await searchPanel.boundingBox();
    await shot(page, "help-results", { highlight: [searchPanel], include: [{ x: spBox.x, y: spBox.y, width: 1000, height: 640 }], pad: 10 });
    await helpInput.fill(""); await page.waitForTimeout(500);
    const index = page.locator(".compliance-help-index");
    const ixBox = await index.boundingBox();
    await shot(page, "help-index", { highlight: [index], include: [{ x: ixBox.x, y: ixBox.y, width: 900, height: 700 }], pad: 10 });
    const open = page.locator(".compliance-help-open:not(.compliance-help-guide)").first();
    const hdrBox = await page.locator(".compliance-help-section-header").first().boundingBox();
    await shot(page, "help-open-section", { highlight: [open], include: [{ x: hdrBox.x + hdrBox.width - 900, y: hdrBox.y - 10, width: 900, height: hdrBox.height + 150 }], pad: 20, aspect: 2.2 });
    const magnifier = page.locator(".compliance-help-magnifier");
    await shot(page, "help-magnifier", { highlight: [magnifier], include: [page.locator(".compliance-help-floating-actions")], pad: 200 });
  });

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
