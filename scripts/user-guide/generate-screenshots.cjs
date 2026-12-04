// Generates the User Guide screenshots for the Compliance Officer dashboard.
// Usage: see agent.md ("User Guide screenshots"). Needs a running copy of the app (BASE, default http://localhost:3101)
// WITHOUT src/middleware.js; lib.cjs intercepts every /api/** call and answers it with the fake data in fixtures.cjs.
// Requires playwright-core and sharp (install them outside the repo or with --no-save) and Chrome (CHROME_PATH).
// Output: WebP files in public/images/user-guide (override with OUT), named as referenced by userGuideContent.js.
const fs = require("node:fs");
const path = require("node:path");
const { open, menu } = require("./lib.cjs");

const OUT = process.env.OUT || path.join(__dirname, "../../public/images/user-guide");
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
// `include` alone frames the image when `exact` is set, so a wide highlighted element can be cropped partially.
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

const sidebarItem = (page, label) => page.locator(".menu-options", { hasText: new RegExp(`^\\s*${label}\\s*$`) }).first();
// Sidebar close-up: the full sidebar width, a few neighbouring items above and below.
async function sidebarShot(page, name, label) {
  const item = sidebarItem(page, label);
  const b = await item.boundingBox();
  await shot(page, name, { highlight: [item], include: [{ x: 0, y: b.y - 100, width: 262, height: b.height + 200 }], pad: 0, aspect: 1.04 });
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

  // ---- Investment Managers
  await section("managers", async () => {
  await goHome();
  await sidebarShot(page, "im-sidebar", "Investment Managers");
  await menu(page, "Investment Managers");
  const addButton = page.getByRole("button", { name: /Add Investment Manager/ });
  await shot(page, "im-add-button", { highlight: [addButton], include: [addButton, page.locator("thead th").last()], pad: 150 });
  await addButton.click(); await page.waitForTimeout(700);
  await shot(page, "im-add-modal", { include: [modal(page)], pad: 10 });
  await page.getByPlaceholder("Username", { exact: true }).fill("j.carter");
  await page.getByPlaceholder("Full Name", { exact: true }).fill("James Carter");
  await page.getByPlaceholder("Email", { exact: true }).fill("james.carter@example.com");
  await page.getByPlaceholder("Phone", { exact: true }).fill("+44 20 7946 0166");
  await page.getByPlaceholder("Password", { exact: true }).fill("Str0ng!Passw0rd");
  await shot(page, "im-add-filled", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
  await shot(page, "im-add-save", { highlight: [footerButton(page, /^Save$/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
  await shot(page, "im-add-cancel", { highlight: [footerButton(page, /Cancel/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
  await closeModal();

  const search = page.locator(".management-filter-search input");
  await search.fill("Priya Raman"); await page.waitForTimeout(600);
  await shot(page, "im-search", { highlight: [search], include: [search], pad: 120 });
  await shot(page, "im-edit-button", { highlight: [row("Priya").getByRole("button", { name: /Edit/ })], include: [row("Priya").locator("td").last(), page.locator("thead th").last()], pad: 120 });
  await row("Priya").getByRole("button", { name: /Edit/ }).click(); await page.waitForTimeout(700);
  await page.getByPlaceholder("Phone", { exact: true }).fill("+44 20 7946 0199");
  await shot(page, "im-edit-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
  await shot(page, "im-edit-save", { highlight: [footerButton(page, /Save Changes/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
  await closeModal();
  await shot(page, "im-email-button", { highlight: [row("Priya").getByRole("button", { name: /Email/ })], include: [row("Priya").locator("td").last(), page.locator("thead th").last()], pad: 120 });
  await row("Priya").getByRole("button", { name: /Delete/ }).click(); await page.waitForTimeout(700);
  await shot(page, "im-delete-modal", { include: [modal(page)], pad: 10 });
  await page.getByPlaceholder("Your password").fill("MyPassword1");
  await shot(page, "im-delete-password", { highlight: [page.getByPlaceholder("Your password")], include: [modal(page)], pad: 30 });
  await shot(page, "im-delete-confirm", { highlight: [footerButton(page, /Delete/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
  await closeModal();
  await search.fill(""); await page.waitForTimeout(300);
  await shot(page, "im-delete-button", { highlight: [row("Priya").getByRole("button", { name: /Delete/ })], include: [row("Priya").locator("td").last(), page.locator("thead th").last()], pad: 120 });
  });

  // ---- Teams
  await section("teams", async () => {
  await goHome();
  await sidebarShot(page, "team-sidebar", "Teams");
  await menu(page, "Teams");
  const addTeam = page.getByRole("button", { name: /Add Team/ });
  await shot(page, "team-add-button", { highlight: [addTeam], include: [addTeam, page.locator("thead th").last()], pad: 150 });
  await addTeam.click(); await page.waitForTimeout(700);
  const teamName = page.getByPlaceholder("Enter team name");
  await teamName.fill("Private Wealth South");
  await shot(page, "team-name", { highlight: [teamName], include: [modal(page).locator(".mk-header"), teamName], pad: 40 });
  const leader = modal(page).locator("select").first();
  await leader.selectOption({ index: 1 });
  await shot(page, "team-leader", { highlight: [leader], include: [teamName, leader], pad: 40 });
  const member = modal(page).locator(".teams-members-section select").first();
  await member.selectOption({ index: 2 });
  await shot(page, "team-member", { highlight: [modal(page).locator(".teams-members-section")], include: [modal(page).locator(".teams-members-section")], pad: 40 });
  await shot(page, "team-save", { highlight: [footerButton(page, /Add Team/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
  await closeModal();
  });

  // ---- Clients
  await section("clients", async () => {
  await goHome();
  await sidebarShot(page, "client-sidebar", "Clients");
  await menu(page, "Clients");
  const addClient = page.getByRole("button", { name: /Add Client/ });
  await shot(page, "client-add-button", { highlight: [addClient], include: [addClient, page.locator("thead th").last()], pad: 150 });
  await addClient.click(); await page.waitForTimeout(700);
  await shot(page, "client-add-modal", { include: [modal(page)], pad: 10 });
  await page.getByPlaceholder("Enter username").fill("l.fairchild");
  await page.getByPlaceholder("Enter full name").fill("Lucy Fairchild");
  await page.getByPlaceholder("Enter email address").fill("lucy.fairchild@example.com");
  await page.getByPlaceholder("Enter phone number").fill("+44 7700 900188");
  await shot(page, "client-add-details", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
  const assign = modal(page).locator("select").nth(2);
  await assign.selectOption({ index: 1 });
  await page.getByPlaceholder("Enter password").fill("Str0ng!Passw0rd");
  await shot(page, "client-add-manager", { highlight: [assign], include: [assign, page.getByPlaceholder("Enter password")], pad: 70 });
  await shot(page, "client-add-save", { highlight: [footerButton(page, /^Save$/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
  await closeModal();
  });

  // ---- Pending Approvals
  await section("approvals", async () => {
  await goHome();
  await sidebarShot(page, "approval-sidebar", "Pending Approvals");
  await menu(page, "Pending Approvals");
  const details = row("Amelia").getByRole("button", { name: /Details/ });
  await shot(page, "approval-details-button", { highlight: [details], include: [row("Amelia").locator("td").last(), page.locator("thead th").last()], pad: 120 });
  await details.click(); await page.waitForTimeout(800);
  await shot(page, "approval-details-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
  await shot(page, "approval-approve", { highlight: [footerButton(page, /Approve/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
  await shot(page, "approval-review", { highlight: [footerButton(page, /Review/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
  await closeModal();
  });

  // ---- Submitted Information (pass key)
  await section("info", async () => {
  await goHome();
  await sidebarShot(page, "info-sidebar", "Submitted Information");
  await menu(page, "Submitted Information");
  await shot(page, "info-keypad", { include: [modal(page)], pad: 10 });
  for (const d of "0000") await page.locator(".pk-pad button", { hasText: new RegExp(`^${d}$`) }).first().click();
  await shot(page, "info-keypad-typed", { highlight: [page.locator(".pk-slots, .pk-display").first()], include: [modal(page)], pad: 10 });
  const enter = footerButton(page, /^Enter$/);
  await shot(page, "info-keypad-enter", { highlight: [enter], include: [modal(page)], pad: 10 });
  await enter.click(); await page.waitForTimeout(2500);
  await shot(page, "info-list", { highlight: [page.locator("tbody tr, .sub-acc").first()], include: [page.locator(".management-filter-search"), page.locator("tbody tr, .sub-acc").first()], pad: 50 });
  });

  // ---- Settings
  await section("settings", async () => {
  await goHome();
  await sidebarShot(page, "settings-sidebar", "Settings");
  await menu(page, "Settings");
  const toggle = (label) => page.locator(".settings-accordion-toggle", { hasText: label }).first();
  await shot(page, "password-header", { highlight: [toggle("Change Profile Password")], include: [toggle("Change Profile Password"), toggle("Change Pass Key")], pad: 60 });
  await toggle("Change Profile Password").click(); await page.waitForTimeout(900);
  await page.locator("#currentPassword").fill("OldPassw0rd!");
  await page.getByPlaceholder("Enter your new password").first().fill("N3wStr0ng!Pass");
  const pwForm = page.locator("form").filter({ has: page.locator("#currentPassword") }).first();
  await shot(page, "password-fields", { highlight: [page.locator("#currentPassword"), page.getByPlaceholder("Enter your new password").first()], include: [pwForm], pad: 30 });
  const changePw = page.getByRole("button", { name: /^Change Password$/ });
  await shot(page, "password-save", { highlight: [changePw], include: [pwForm], pad: 30 });
  await toggle("Change Profile Password").click(); await page.waitForTimeout(700);

  await shot(page, "passkey-header", { highlight: [toggle("Change Pass Key")], include: [toggle("Change Profile Password"), toggle("Change Pass Key"), toggle("Appearance")], pad: 60 });
  await toggle("Change Pass Key").click(); await page.waitForTimeout(900);
  const pk1 = page.locator("form").filter({ hasText: "Pass Key 1" }).first();
  const currentPw = pk1.getByPlaceholder("Enter your current password");
  await currentPw.fill("MyPassword1");
  await pk1.getByPlaceholder("4 digits", { exact: true }).fill("4827");
  await pk1.getByPlaceholder("Repeat 4 digits").fill("4827");
  await shot(page, "passkey-fields", { highlight: [currentPw, pk1.getByPlaceholder("4 digits", { exact: true }), pk1.getByPlaceholder("Repeat 4 digits")], include: [currentPw, pk1.getByPlaceholder("Repeat 4 digits")], pad: 90 });
  const change1 = page.getByRole("button", { name: /Change Pass Key 1/ });
  await shot(page, "passkey-save", { highlight: [change1], include: [currentPw, change1], pad: 80 });
  await toggle("Change Pass Key").click(); await page.waitForTimeout(700);

  await shot(page, "appearance-header", { highlight: [toggle("Appearance")], include: [toggle("Change Pass Key"), toggle("Appearance")], pad: 60 });
  await toggle("Appearance").click(); await page.waitForTimeout(900);
  const darkToggle = page.locator(".settings-accordion-panel [role=switch], [role=switch]").first();
  await shot(page, "appearance-dark", { highlight: [darkToggle], include: [toggle("Appearance"), darkToggle], pad: 60 });

  });

  // ---- Dashboard and top bar
  await section("dashboard", async () => {
    await goHome();
    await sidebarShot(page, "dash-sidebar", "Dashboard");
    const stats = page.locator(".dsh-stats");
    const cards = page.locator(".dsh-stat");
    await shot(page, "dash-cards", { highlight: [stats], include: [stats], pad: 30, aspect: 2.4 });
    await shot(page, "dash-cards-people", { highlight: [cards.nth(0), cards.nth(1)], include: [cards.nth(0), cards.nth(1)], pad: 50 });
    await shot(page, "dash-cards-onboarding", { highlight: [cards.nth(2), cards.nth(3)], include: [cards.nth(2), cards.nth(3)], pad: 50 });
    const panel = (title) => page.locator(".dsh-panel").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).first();
    const progress = panel("Onboarding Progress by Client");
    await shot(page, "dash-progress", { highlight: [progress], include: [progress], pad: 30 });
    await progress.locator("select").selectOption("completed"); await page.waitForTimeout(500);
    await shot(page, "dash-progress-filter", { highlight: [progress.locator("select")], include: [progress], pad: 30 });
    await progress.locator("select").selectOption("all");
    const pending = panel("Pending Approvals");
    await shot(page, "dash-pending", { highlight: [pending], include: [pending], pad: 30 });
    await shot(page, "dash-pending-review", { highlight: [pending.locator(".dsh-inline-action").first()], include: [pending], pad: 30 });
    await shot(page, "dash-pending-viewall", { highlight: [pending.locator(".dsh-text-action")], include: [pending], pad: 30 });
    const quick = panel("Quick Actions");
    await shot(page, "dash-quick", { highlight: [quick], include: [quick], pad: 30 });
    const recent = panel("Recently Submitted Information");
    await shot(page, "dash-recent", { highlight: [recent], include: [recent], pad: 30 });
    await shot(page, "dash-recent-viewall", { highlight: [recent.locator(".dsh-text-action")], include: [recent], pad: 30 });
    const perf = panel("Investment Manager Performance");
    await shot(page, "dash-performance", { highlight: [perf], include: [perf], pad: 30 });
    await perf.locator("select").selectOption("all"); await page.waitForTimeout(500);
    await shot(page, "dash-performance-period", { highlight: [perf.locator("select")], include: [perf], pad: 30 });
    await perf.locator("select").selectOption("this_month");

    const search = page.locator(".dashboard-header-search-input");
    const searchBox = await search.boundingBox();
    await shot(page, "header-search", { highlight: [search], include: [{ x: searchBox.x, y: 0, width: searchBox.width, height: 200 }], pad: 40, aspect: 2.2 });
    await search.fill("teams"); await page.waitForTimeout(400);
    const results = page.locator(".dashboard-header-search-results");
    await shot(page, "header-search-results", { highlight: [results], include: [search, results], pad: 80, aspect: 2.2 });
    await search.fill(""); await page.mouse.click(900, 600);
    const bell = page.locator(".dashboard-header-icon-button[aria-label^='Notifications']");
    const theme = page.locator(".dashboard-header-icon-button[aria-label^='Appearance']");
    const flag = page.locator(".dashboard-header-icon-button[aria-label^='Language']");
    const gear = page.locator(".dashboard-header-icon-button[aria-label='Settings']");
    const account = page.locator(".dashboard-account-trigger").last();
    const icons = [bell, theme, flag, gear];
    for (const [name, target] of [["header-bell", bell], ["header-theme", theme], ["header-flag", flag], ["header-gear", gear]]) {
      await shot(page, name, { highlight: [target], include: [...icons, account], pad: 50, aspect: 2.4 });
    }
    await shot(page, "header-account", { highlight: [account], include: [...icons, account], pad: 60, aspect: 2.4 });
    await account.click(); await page.waitForTimeout(500);
    const dropdown = page.locator(".dashboard-account-dropdown");
    await shot(page, "header-account-menu", { highlight: [dropdown], include: [account, dropdown], pad: 90, aspect: 1.5 });
    await shot(page, "header-logout", { highlight: [dropdown.getByRole("button", { name: /Log Out/ })], include: [account, dropdown], pad: 90, aspect: 1.5 });
    await page.keyboard.press("Escape");
    const toggleButton = page.locator(".dashboard-sidebar-toggle");
    await shot(page, "sidebar-collapse", { highlight: [toggleButton], include: [{ x: 0, y: 0, width: 262, height: 260 }], pad: 0, aspect: 1.04 });
    await toggleButton.click(); await page.waitForTimeout(700);
    await shot(page, "sidebar-collapsed", { highlight: [toggleButton], include: [{ x: 0, y: 0, width: 160, height: 260 }], pad: 40, aspect: 1.04 });
    await toggleButton.click(); await page.waitForTimeout(500);
  });

  // ---- Row actions, search and pagination on the list pages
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
  const typeSearch = async (name, text) => {
    await searchInput().fill(text); await page.waitForTimeout(600);
    await shot(page, name, { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
  };

  await section("managers-more", async () => {
    await goHome(); await menu(page, "Investment Managers");
    await shot(page, "im-filter", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
  });

  await section("teams-more", async () => {
    await goHome(); await menu(page, "Teams");
    const team = row("Private Wealth North");
    await shot(page, "team-filter", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    await typeSearch("team-search", "Private Wealth");
    await rowAction("team-edit-button", team.getByRole("button", { name: /Edit/ }), team);
    await team.getByRole("button", { name: /Edit/ }).click(); await page.waitForTimeout(700);
    await shot(page, "team-edit-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await shot(page, "team-edit-save", { highlight: [footerButton(page, /Save Changes/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await closeModal();
    await rowAction("team-view-button", team.getByRole("button", { name: /View/ }), team);
    await team.getByRole("button", { name: /View/ }).click(); await page.waitForTimeout(700);
    await shot(page, "team-view-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await shot(page, "team-view-message", { highlight: [modal(page).getByRole("link", { name: /Send message to team/ })], include: [modal(page)], pad: 10 });
    await closeModal();
    await rowAction("team-email-button", team.getByRole("link", { name: /Email Team Leader/ }), team);
    await rowAction("team-delete-button", team.getByRole("button", { name: /Delete/ }), team);
    await deleteFlow("team", team);
  });

  await section("clients-more", async () => {
    await goHome(); await menu(page, "Clients");
    await shot(page, "client-filter", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    const pager = page.locator(".generic-table-page-btn");
    await shot(page, "client-pager", { highlight: [pager.first(), pager.last()], include: [pager.first(), pager.last()], pad: 240 });
    await typeSearch("client-search", "Isabella");
    const client = row("Isabella");
    await rowAction("client-edit-button", client.getByRole("button", { name: /Edit/ }), client);
    await client.getByRole("button", { name: /Edit/ }).click(); await page.waitForTimeout(700);
    await shot(page, "client-edit-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await shot(page, "client-edit-share", { highlight: [modal(page).locator("label.mk-check")], include: [modal(page)], pad: 10 });
    await shot(page, "client-edit-save", { highlight: [footerButton(page, /Save Changes/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await closeModal();
    await rowAction("client-info-button", client.getByRole("button", { name: /Info/ }), client);
    await client.getByRole("button", { name: /Info/ }).click(); await page.waitForTimeout(900);
    await shot(page, "client-info-modal", { include: [modal(page)], pad: 10 });
    await closeModal();
    await rowAction("client-email-button", client.getByRole("button", { name: /Email/ }), client);
    await rowAction("client-delete-button", client.getByRole("button", { name: /Delete/ }), client);
    await deleteFlow("client", client);
    await searchInput().fill("Lydia"); await page.waitForTimeout(600);
    const scheduled = row("Lydia");
    await rowAction("client-schedule-button", scheduled.getByRole("button", { name: /Info/ }), scheduled);
    await scheduled.getByRole("button", { name: /Info/ }).click(); await page.waitForTimeout(1200);
    await shot(page, "client-schedule-modal", { include: [modal(page)], pad: 10 });
    await closeModal();
  });

  await section("onboarding", async () => {
    await goHome();
    await sidebarShot(page, "onb-sidebar", "Onboarding Status");
    await menu(page, "Onboarding Status");
    const controls = [page.locator("select").nth(0), page.locator("select").nth(1), searchInput()];
    await shot(page, "onb-filters", { highlight: controls, include: controls, pad: 50, aspect: 2.2 });
    await searchInput().fill("Isabella"); await page.waitForTimeout(500);
    await shot(page, "onb-search", { highlight: controls, include: controls, pad: 50, aspect: 2.2 });
    await searchInput().fill(""); await page.waitForTimeout(400);
    const first = page.locator(".onbs-list").locator(":scope > *").first();
    const detailsButton = first.getByRole("button", { name: /Details/ });
    const firstBox = await first.boundingBox();
    const rightEnd = { x: firstBox.x + firstBox.width - 900, y: firstBox.y, width: 900, height: firstBox.height };
    await shot(page, "onb-details-button", { highlight: [detailsButton], include: [rightEnd], pad: 30, aspect: 2.2 });
    await detailsButton.click(); await page.waitForTimeout(1500);
    await shot(page, "onb-timeline", { highlight: [first], include: [first], pad: 15, aspect: 2.4 });
    const nearButton = async (button) => {
      const b = await button.boundingBox();
      return { x: b.x - 500, y: b.y - 60, width: 700, height: b.height + 120 };
    };
    const submittedButton = first.getByRole("button", { name: /Submitted Information/ });
    const notifyButton = first.getByRole("button", { name: /Notify Investment Manager/ });
    await shot(page, "onb-submitted-link", { highlight: [submittedButton], include: [await nearButton(submittedButton)], pad: 10, aspect: 2.2 });
    await shot(page, "onb-notify", { highlight: [notifyButton], include: [await nearButton(notifyButton)], pad: 10, aspect: 2.2 });
    const topLeft = { x: firstBox.x, y: firstBox.y, width: 1000, height: 330 };
    await first.locator(".onbs-tab", { hasText: "Client Details" }).click(); await page.waitForTimeout(700);
    await shot(page, "onb-tab-details", { highlight: [first.locator(".onbs-tab", { hasText: "Client Details" })], include: [{ ...topLeft, height: 420 }], pad: 10, aspect: 1.9 });
    await first.locator(".onbs-tab", { hasText: "Remarks" }).click(); await page.waitForTimeout(700);
    await shot(page, "onb-tab-remarks", { highlight: [first.locator(".onbs-tab", { hasText: "Remarks" })], include: [topLeft], pad: 10, aspect: 1.9 });
  });

  await section("approvals-more", async () => {
    await goHome(); await menu(page, "Pending Approvals");
    await shot(page, "approval-filter", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    await typeSearch("approval-search", "Amelia");
    const client = row("Amelia");
    await client.getByRole("button", { name: /Details/ }).click(); await page.waitForTimeout(800);
    await shot(page, "approval-email", { highlight: [footerButton(page, /Email/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await shot(page, "approval-verify", { highlight: [footerButton(page, /Verify/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await shot(page, "approval-close", { highlight: [modal(page).locator(".mk-close")], include: [modal(page)], pad: 10 });
    await closeModal();
    await rowAction("approval-delete-button", client.getByRole("button", { name: /Delete/ }), client);
    await deleteFlow("approval", client);
  });

  await section("underreview", async () => {
    await goHome();
    await sidebarShot(page, "review-sidebar", "Under Review");
    await menu(page, "Under Review");
    await shot(page, "review-filter", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    await typeSearch("review-search", "Thomas");
    const client = row("Thomas");
    await rowAction("review-details-button", client.getByRole("button", { name: /Details/ }), client);
    await client.getByRole("button", { name: /Details/ }).click(); await page.waitForTimeout(800);
    await shot(page, "review-details-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await shot(page, "review-approve", { highlight: [footerButton(page, /Approve/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await shot(page, "review-verify", { highlight: [footerButton(page, /Verify/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await shot(page, "review-email", { highlight: [footerButton(page, /Email/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await closeModal();
    await rowAction("review-delete-button", client.getByRole("button", { name: /Delete/ }), client);
    await deleteFlow("review", client);
  });

  await section("reports", async () => {
    await goHome();
    await sidebarShot(page, "reports-sidebar", "Reports");
    await menu(page, "Reports");
    await shot(page, "reports-filter", { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
    const head = page.locator("thead").first();
    const headBox = await head.boundingBox();
    const selectBox = await filterBar()[0].boundingBox();
    await shot(page, "reports-columns", { highlight: [head], include: [{ x: headBox.x, y: selectBox.y - 10, width: 950, height: headBox.y + headBox.height - selectBox.y + 70 }], pad: 20, aspect: 2.2 , exact: true });
  });

  await section("notifications", async () => {
    await goHome();
    await sidebarShot(page, "notif-sidebar", "Notifications");
    await menu(page, "Notifications");
    const readFilter = page.locator("select").nth(0);
    const fieldFilter = page.locator("select").nth(1);
    await readFilter.selectOption({ label: "Unread" }); await page.waitForTimeout(500);
    await shot(page, "notif-read-filter", { highlight: [readFilter], include: [readFilter, fieldFilter, searchInput()], pad: 50, aspect: 2.2 });
    await readFilter.selectOption({ index: 0 }); await page.waitForTimeout(500);
    await fieldFilter.selectOption({ label: "Title" }); await page.waitForTimeout(500);
    await searchInput().fill("client"); await page.waitForTimeout(500);
    await shot(page, "notif-search", { highlight: [fieldFilter, searchInput()], include: [readFilter, fieldFilter, searchInput()], pad: 50, aspect: 2.2 });
    await searchInput().fill(""); await fieldFilter.selectOption({ index: 0 }); await page.waitForTimeout(400);
    const open = page.locator("button.management-row-action.is-info").first();
    await shot(page, "notif-open-button", { highlight: [open], include: [row(/.*/).locator("td").last(), page.locator("thead th").last()], pad: 140 });
    await open.click(); await page.waitForTimeout(900);
    await shot(page, "notif-modal", { include: [modal(page)], pad: 10 });
    await shot(page, "notif-close", { highlight: [footerButton(page, /Close/)], include: [modal(page)], pad: 10 });
    await closeModal();
  });

  // Close-up of a filter bar plus the first table rows under it, without the page header or full table width.
  const barCrop = async (name, bar) => {
    const first = await bar[0].boundingBox(); const last = await bar[bar.length - 1].boundingBox();
    const area = { x: first.x, y: first.y, width: last.x + last.width - first.x, height: 170 };
    await shot(page, name, { highlight: bar, include: [area], pad: 30, aspect: 2.2 });
  };
  const unlock = async (digits = "0000") => {
    for (const d of digits) await page.locator(".pk-pad button", { hasText: new RegExp(`^${d}$`) }).first().click();
    await footerButton(page, /^Enter$/).click(); await page.waitForTimeout(2500);
  };
  const toggleOf = (label) => page.locator(".settings-accordion-toggle", { hasText: label }).first();

  await section("info-more", async () => {
    await goHome(); await menu(page, "Submitted Information");
    await shot(page, "info-keypad-cancel", { highlight: [footerButton(page, /^Cancel$/)], include: [modal(page)], pad: 10 });
    await unlock();
    const toolbar = [page.locator(".sub-toolbar select").first(), page.locator(".sub-toolbar input").first()];
    await barCrop("info-filter", toolbar);
    await toolbar[1].fill("isabella"); await page.waitForTimeout(600);
    await barCrop("info-search", toolbar);
    await toolbar[1].fill(""); await page.waitForTimeout(400);
    const acc = page.locator(".sub-acc").first();
    const headBox = await acc.locator(".sub-acc-head").boundingBox();
    const leftPart = { x: headBox.x, y: headBox.y - 10, width: 900, height: headBox.height + 20 };
    await shot(page, "info-expand", { highlight: [acc.locator(".sub-acc-toggle")], include: [leftPart], pad: 40, aspect: 2.4 });
    await acc.locator(".sub-acc-toggle").click(); await page.waitForTimeout(1200);
    const phasesBox = await acc.locator(".sub-acc-card").boundingBox();
    await shot(page, "info-phases", { highlight: [acc.locator(".sub-acc-card")], include: [{ x: phasesBox.x, y: phasesBox.y, width: 1000, height: phasesBox.height }], pad: 15, aspect: 2.4 , exact: true });
    const viewPhase = acc.locator(".sub-phase").first().getByRole("button", { name: /View/ });
    const cardBox = await acc.locator(".sub-acc-card").boundingBox();
    const rightPart = { x: cardBox.x + cardBox.width - 800, y: cardBox.y, width: 800, height: cardBox.height };
    await shot(page, "info-phase-view", { highlight: [viewPhase], include: [rightPart], pad: 30, aspect: 2.2 });
    await viewPhase.click(); await page.waitForTimeout(1500);
    await shot(page, "info-phase-modal", { include: [modal(page)], pad: 10 });
    await shot(page, "info-phase-close", { highlight: [footerButton(page, /Close/)], include: [modal(page)], pad: 10 });
    await closeModal();
    await acc.locator(".sub-acc-toggle").click(); await page.waitForTimeout(700);
    const latest = acc.getByRole("button", { name: /View latest submission/ });
    const rowBox = await acc.locator(".sub-acc-head").boundingBox();
    const rowRight = { x: rowBox.x + rowBox.width - 800, y: rowBox.y - 10, width: 800, height: rowBox.height + 20 };
    await shot(page, "info-latest-button", { highlight: [latest], include: [rowRight], pad: 40, aspect: 2.4 });
  });

  await section("documents", async () => {
    await goHome();
    await sidebarShot(page, "docs-sidebar", "Submitted Documents");
    await menu(page, "Submitted Documents");
    await shot(page, "docs-keypad", { include: [modal(page)], pad: 10 });
    for (const d of "0000") await page.locator(".pk-pad button", { hasText: new RegExp(`^${d}$`) }).first().click();
    await shot(page, "docs-keypad-typed", { highlight: [page.locator(".pk-slots, .pk-display").first()], include: [modal(page)], pad: 10 });
    await shot(page, "docs-keypad-enter", { highlight: [footerButton(page, /^Enter$/)], include: [modal(page)], pad: 10 });
    await footerButton(page, /^Enter$/).click(); await page.waitForTimeout(2500);
    await shot(page, "docs-list", { highlight: [page.locator("tbody")], include: [page.locator("thead"), page.locator("tbody")], pad: 20, aspect: 3.4 });
    await barCrop("docs-filter", filterBar());
    await searchInput().fill("Sophie"); await page.waitForTimeout(600);
    await barCrop("docs-search", filterBar());
    await searchInput().fill(""); await page.waitForTimeout(400);
    const review = row("Isabella").getByRole("button", { name: /Review/ });
    await rowAction("docs-review-button", review, row("Isabella"));
    await review.click(); await page.waitForTimeout(1200);
    await shot(page, "docs-review-modal", { include: [modal(page)], pad: 10 });
    const radios = page.locator("input[name=submittedDocument]");
    await radios.nth(1).check({ force: true }); await page.waitForTimeout(400);
    await shot(page, "docs-select", { highlight: [radios.nth(1).locator("xpath=ancestor::*[self::label or self::li or self::div][1]")], include: [modal(page)], pad: 10 });
    await shot(page, "docs-view-doc", { highlight: [footerButton(page, /View Doc/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await footerButton(page, /View Doc/).click(); await page.waitForTimeout(2000);
    const viewer = page.locator(".mk-card").last();
    await shot(page, "docs-viewer", { include: [viewer], pad: 10 });
    await shot(page, "docs-viewer-back", { highlight: [viewer.locator(".mk-footer").getByRole("button", { name: /Back to Documents/ })], include: [viewer.locator(".mk-footer")], pad: 60 });
    await shot(page, "docs-viewer-open", { highlight: [viewer.locator(".mk-footer").getByText("Open Document")], include: [viewer.locator(".mk-footer")], pad: 60 });
    await viewer.locator(".mk-footer").getByRole("button", { name: /Back to Documents/ }).click(); await page.waitForTimeout(800);
    await closeModal();
  });

  await section("settings-more", async () => {
    await goHome(); await menu(page, "Settings");
    const summary = page.locator(".settings-summary-row");
    const summaryBox = await summary.boundingBox();
    await shot(page, "settings-summary", { highlight: [summary], include: [{ x: summaryBox.x, y: summaryBox.y, width: 950, height: summaryBox.height }], pad: 40, aspect: 2.4 , exact: true });
    await shot(page, "personal-header", { highlight: [toggleOf("Personal Information")], include: [toggleOf("Language"), toggleOf("Personal Information"), toggleOf("Company Information")], pad: 60 });
    await toggleOf("Personal Information").click(); await page.waitForTimeout(900);
    const personal = page.locator(".settings-accordion-item[data-section]").filter({ hasText: "Personal Information" }).first();
    await shot(page, "personal-panel", { highlight: [personal.locator(".settings-information-grid")], include: [personal], pad: 30 });
    const pEdit = personal.getByRole("button", { name: /Edit/ });
    await shot(page, "personal-edit-button", { highlight: [pEdit], include: [personal], pad: 30 });
    await pEdit.click(); await page.waitForTimeout(900);
    await shot(page, "personal-edit-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await shot(page, "personal-edit-save", { highlight: [footerButton(page, /Save Changes/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await shot(page, "personal-edit-cancel", { highlight: [footerButton(page, /Cancel/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await closeModal();
    await toggleOf("Personal Information").click(); await page.waitForTimeout(700);

    await shot(page, "company-header", { highlight: [toggleOf("Company Information")], include: [toggleOf("Language"), toggleOf("Personal Information"), toggleOf("Company Information")], pad: 60 });
    await toggleOf("Company Information").click(); await page.waitForTimeout(900);
    const company = page.locator(".settings-accordion-item[data-section]").filter({ hasText: "Company Information" }).first();
    await shot(page, "company-panel", { highlight: [company.locator(".settings-information-grid")], include: [company], pad: 30 });
    const cEdit = company.getByRole("button", { name: /Edit/ });
    await shot(page, "company-edit-button", { highlight: [cEdit], include: [company], pad: 30 });
    await cEdit.click(); await page.waitForTimeout(900);
    await shot(page, "company-edit-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await shot(page, "company-edit-save", { highlight: [footerButton(page, /Save/)], include: [modal(page).locator(".mk-footer")], pad: 60 });
    await closeModal();
    await toggleOf("Company Information").click(); await page.waitForTimeout(700);

    await shot(page, "language-header", { highlight: [toggleOf("Language")], include: [toggleOf("Language"), toggleOf("Personal Information")], pad: 60 });
    await toggleOf("Language").click(); await page.waitForTimeout(900);
    const picker = page.locator(".settings-language-select");
    await shot(page, "language-select", { highlight: [picker], include: [page.locator(".settings-language")], pad: 50 });
    await picker.locator(".settings-language-trigger").click(); await page.waitForTimeout(600);
    await shot(page, "language-options", { highlight: [page.locator(".settings-language-options")], include: [page.locator(".settings-language"), page.locator(".settings-language-options")], pad: 50 });
    await page.keyboard.press("Escape");
  });

  await section("help", async () => {
    await goHome();
    await sidebarShot(page, "help-sidebar", "Help");
    await menu(page, "Help");
    const searchPanel = page.locator(".compliance-help-search-panel");
    await shot(page, "help-search-panel", { highlight: [searchPanel], include: [searchPanel], pad: 20, aspect: 3.4 });
    const helpInput = page.locator(".compliance-help-search-field input");
    await helpInput.fill("password"); await page.waitForTimeout(700);
    const spBox = await searchPanel.boundingBox();
    await shot(page, "help-search", { highlight: [searchPanel], include: [{ x: spBox.x, y: spBox.y, width: 1000, height: 640 }], pad: 10 });
    await helpInput.fill(""); await page.waitForTimeout(500);
    const index = page.locator(".compliance-help-index");
    const ixBox = await index.boundingBox();
    await shot(page, "help-index", { highlight: [index], include: [{ x: ixBox.x, y: ixBox.y, width: 900, height: 700 }], pad: 10 });
    const open = page.locator(".compliance-help-open").first();
    const hdrBox = await page.locator(".compliance-help-section-header").first().boundingBox();
    await shot(page, "help-open-section", { highlight: [open], include: [{ x: hdrBox.x + hdrBox.width - 900, y: hdrBox.y - 10, width: 900, height: hdrBox.height + 150 }], pad: 20, aspect: 2.2 });
    const magnifier = page.locator(".compliance-help-magnifier");
    await shot(page, "help-magnifier", { highlight: [magnifier], include: [page.locator(".compliance-help-floating-actions")], pad: 200 });
    await page.evaluate(() => window.scrollTo(0, 1600)); await page.locator(".compliance-help-articles").evaluate((el) => { let p = el; while (p) { p.scrollTop = 1600; p = p.parentElement; } }); await page.waitForTimeout(900);
    const top = page.locator(".compliance-help-back-to-top");
    await shot(page, "help-back-top", { highlight: [top], include: [page.locator(".compliance-help-floating-actions")], pad: 200 });
  });

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
