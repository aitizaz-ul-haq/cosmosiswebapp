// Generate report-only User Guide screenshots for either staff role using intercepted fake APIs.
const path = require("node:path");
process.env.OUT ||= path.join(__dirname, "../../public/images/user-guide", process.env.ROLE === "rm" ? "rm" : "");
const { createHarness } = require("./rm-shot-helpers.cjs");

async function generate() {
  const h = await createHarness();
  const { browser, page, state, menu, shot, sidebarShot, modal, footerButton } = h;
  const manager = process.env.ROLE === "rm";
  const table = page.locator(".client-reports-table");
  const search = () => table.locator('input[type="search"]');
  const currentRow = () => table.locator("tbody tr").filter({ hasText: "Isabella" }).first();
  const close = async () => { await footerButton(page, "Close").click(); await page.locator(".client-report-overlay").waitFor({ state: "detached" }); };
  try {
    await sidebarShot(page, "reports-sidebar", "Reports");
    await menu(page, "Reports");
    await table.locator("tbody tr").first().waitFor();
    await shot(page, "reports-page", { highlight: [table.locator("thead"), table.locator("tbody tr").first().locator("td").last()], include: [table.locator(".management-table-heading"), table.locator(".management-table-toolbar"), table.locator("tbody tr").nth(3)], pad: 25, aspect: 1.8 });
    await table.locator("select").selectOption("fullName");
    await search().fill("Isabella"); await page.waitForTimeout(300);
    await shot(page, "reports-search", { highlight: [table.locator("select"), search()], include: [table.locator(".management-table-toolbar"), currentRow()], pad: 25, aspect: 2 });
    await search().fill(""); await table.locator("select").selectOption("all"); await page.waitForTimeout(300);
    const pagination = table.locator(".generic-table-pagination");
    await pagination.scrollIntoViewIfNeeded();
    await shot(page, "reports-pagination", { highlight: [pagination], include: [pagination], pad: 30, aspect: 3.4 });
    await search().fill("Isabella"); await page.waitForTimeout(300); await currentRow().scrollIntoViewIfNeeded();
    const view = currentRow().getByRole("button", { name: "View reports", exact: true });
    await shot(page, "report-view", { highlight: [view], include: [currentRow()], pad: 35, aspect: 2.2 });
    if (manager) {
      const generate = currentRow().getByRole("button", { name: "Generate report", exact: true });
      await shot(page, "report-generate", { highlight: [generate], include: [currentRow()], pad: 35, aspect: 2.2 });
      await generate.click(); await page.locator("#client-report-remarks").waitFor();
      const info = modal(page).locator(".mk-section").first();
      await shot(page, "report-form", { highlight: [info], include: [modal(page).locator(".mk-header"), info], pad: 25, aspect: 1.9 });
      await page.locator("#client-report-remarks").fill("Personal details and source of wealth have been reviewed. Follow up with the client to complete the financial profile, risk assessment, signature and documentation.");
      await shot(page, "report-remarks", { highlight: [page.locator("#client-report-remarks")], include: [modal(page).locator(".mk-section").nth(1)], pad: 30, aspect: 2 });
      const phases = modal(page).locator(".client-report-phases");
      await phases.scrollIntoViewIfNeeded();
      await shot(page, "report-phases", { highlight: [phases], include: [phases.locator("..").locator(".client-report-progress"), phases], pad: 25, aspect: 1.8 });
      await shot(page, "report-cancel", { highlight: [footerButton(page, "Cancel")], include: [modal(page).locator(".mk-footer")], pad: 45, aspect: 2.8 });
      await shot(page, "report-save", { highlight: [footerButton(page, "Save report")], include: [modal(page).locator(".mk-footer")], pad: 45, aspect: 2.8 });
      state.reportSaveFailure = true;
      await footerButton(page, "Save report").click(); await modal(page).getByRole("alert").waitFor();
      await shot(page, "report-retry", { highlight: [footerButton(page, "Retry")], include: [modal(page).getByRole("alert"), modal(page).locator(".mk-footer")], pad: 35, aspect: 2.8 });
      state.reportSaveFailure = false;
      await footerButton(page, "Retry").click(); await modal(page).locator(".client-report-saved").waitFor();
      await shot(page, "report-details", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 16, aspect: 1.1 });
      await footerButton(page, "Back to reports").click();
    } else {
      const latest = currentRow().getByRole("button", { name: "Latest report", exact: true });
      await shot(page, "report-latest", { highlight: [latest], include: [currentRow()], pad: 35, aspect: 2.2 });
      await view.click(); await modal(page).locator(".client-report-history").waitFor();
    }
    const history = modal(page).locator(".client-report-history");
    const sidebar = history.locator(".onboarding-report-reader-sidebar");
    const detail = history.locator(".onboarding-report-reader-detail");
    const reportButtons = sidebar.locator("button[data-report-id]");
    await reportButtons.first().waitFor();
    await detail.locator(".client-report-remarks").waitFor();
    await shot(page, "report-history", { highlight: [sidebar.locator('input[type="search"]'), reportButtons.first()], include: [modal(page).locator(".mk-header"), history], pad: 20, aspect: 1.4 });
    const contact = footerButton(page, manager ? "Contact Compliance Officer" : "Contact Investment Manager");
    await shot(page, "report-contact", { highlight: [contact], include: [modal(page)], pad: 16, aspect: 1.4 });
    const open = reportButtons.nth((await reportButtons.count()) > 1 ? 1 : 0);
    await open.scrollIntoViewIfNeeded();
    await open.click(); await detail.locator(".client-report-remarks").waitFor();
    await shot(page, "report-open", { highlight: [open, detail], include: [sidebar, detail], pad: 20, aspect: 1.5 });
    if (!manager) {
      const phases = detail.locator(".client-report-phases"); await phases.scrollIntoViewIfNeeded();
      await shot(page, "report-phases", { highlight: [phases], include: [phases.locator("..").locator(".client-report-progress"), phases], pad: 25, aspect: 1.8 });
    }
    await shot(page, "report-close", { highlight: [footerButton(page, "Close")], include: [modal(page).locator(".mk-footer")], pad: 45, aspect: 2.8 });
    await close();
    if (!manager) {
      await currentRow().getByRole("button", { name: "Latest report", exact: true }).click();
      await modal(page).locator(".client-report-remarks").waitFor();
      await shot(page, "report-details", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 16, aspect: 1.1 });
      await close();
    }
    state.reportLoadFailure = true;
    if (manager) {
      await menu(page, "Dashboard"); await menu(page, "Reports");
      await table.getByRole("alert").waitFor();
      await shot(page, "report-load-retry", { highlight: [table.getByRole("button", { name: "Retry", exact: true })], include: [table.locator(".management-table-heading"), table.locator(".client-report-error")], pad: 35, aspect: 2 });
    } else {
      await view.click(); await modal(page).getByRole("alert").waitFor();
      await shot(page, "report-retry", { highlight: [modal(page).getByRole("button", { name: "Retry", exact: true })], include: [modal(page)], pad: 25, aspect: 1.4 });
    }
    if (h.errors.length) throw new Error(h.errors.join("\n"));
    console.log(`Report guide screenshots complete for ${manager ? "Investment Manager" : "Compliance Officer"}.`);
  } finally { await browser.close(); }
}

module.exports = generate;
if (require.main === module) generate().catch((error) => { console.error(error.message); process.exitCode = 1; });
