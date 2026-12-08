// Capture team assessment guides with fictitious accounts and intercepted APIs only.
const path = require("node:path");
process.env.OUT ||= path.join(__dirname, "../../public/images/user-guide", process.env.ROLE === "rm" ? "rm" : "");
process.env.TEAM_ASSESSMENT_GUIDE = "1";
const { createHarness } = require("./rm-shot-helpers.cjs");

async function generate() {
  const h = await createHarness();
  const { browser, page, menu, modal, shot, sidebarShot, footerButton } = h;
  try {
    if (process.env.ROLE === "rm") {
      await sidebarShot(page, "teams-sidebar", "Team");
      await menu(page, "Team");
      const table = page.locator(".rm-teams-page");
      await table.locator("tbody tr").first().waitFor();
      await shot(page, "teams-list", { highlight: [table.locator("thead"), table.locator("tbody tr").first()], include: [table], pad: 20, aspect: 1.6 });
      await shot(page, "teams-note", { highlight: [table.locator(".management-table-heading")], include: [table.locator(".management-table-heading"), table.locator(".management-table-toolbar")], pad: 30, aspect: 2.5 });
      await shot(page, "teams-field", { highlight: [table.locator("select")], include: [table.locator(".management-table-toolbar")], pad: 30, aspect: 2.5 });
      await table.locator('input[type="search"]').fill("Private Wealth North");
      await shot(page, "teams-search", { highlight: [table.locator('input[type="search"]')], include: [table.locator(".management-table-toolbar"), table.locator("tbody tr").first()], pad: 25, aspect: 2 });
      await table.locator('input[type="search"]').fill("");
      await shot(page, "teams-pagination", { highlight: [table.locator(".generic-table-pagination")], include: [table.locator(".generic-table-pagination")], pad: 30, aspect: 3.4 });
      await table.locator("[data-rm-team-id]").first().click();
      await page.locator("[data-evaluation-open-members]").waitFor();
      await shot(page, "team-details", { highlight: [page.locator("[data-evaluation-open-members]")], include: [modal(page)], pad: 16, aspect: 1.1 });
      await page.locator("[data-evaluation-open-members]").click();
      const members = page.locator(".team-evaluation-members");
      await members.locator("tbody tr").first().waitFor();
      await shot(page, "team-evaluate-members", { highlight: [members.locator('[data-evaluation-action="evaluate"]').first()], include: [modal(page)], pad: 16, aspect: 1.4 });
      await members.locator('[data-evaluation-action="evaluate"]').first().click();
      await page.locator("#team-evaluation-rating").selectOption("4");
      await page.locator("#team-evaluation-remarks").fill("Keeps client records clear, follows up promptly and supports colleagues with outstanding onboarding requirements.");
      await shot(page, "team-evaluation-form", { highlight: [page.locator("#team-evaluation-form"), footerButton(page, "Submit assessment")], include: [modal(page)], pad: 16, aspect: 1.3 });
      await footerButton(page, "Back to members").click();
      await members.locator('[data-evaluation-action="history"]').first().click();
      const history = page.locator(".team-assessment-history");
      await history.locator("[data-assessment-open]").first().waitFor();
      await shot(page, "team-assessment-history", { highlight: [history.locator("[data-assessment-open]").first()], include: [modal(page)], pad: 16, aspect: 1.4 });
      await history.locator("[data-assessment-open]").first().click();
      await page.locator(".team-assessment-notes").waitFor();
      await shot(page, "team-assessment-details", { highlight: [page.locator(".team-assessment-notes")], include: [modal(page)], pad: 16, aspect: 1.1 });
    } else {
      await menu(page, "Investment Managers");
      const managerRow = page.locator("tbody tr").filter({ hasText: "Priya Raman" }).first();
      await managerRow.getByRole("button", { name: "Details", exact: true }).click();
      const history = page.locator(".team-assessment-history");
      await history.locator("[data-assessment-open]").first().waitFor();
      await shot(page, "im-details", { highlight: [history], include: [modal(page)], pad: 16, aspect: 1.1 });
      await history.locator("[data-assessment-open]").first().click();
      await page.locator(".team-assessment-detail").waitFor();
      await shot(page, "im-assessment-details", { highlight: [page.locator(".team-assessment-detail")], include: [modal(page)], pad: 16, aspect: 1.1 });
      const remarks = page.getByLabel("Add Compliance Officer remarks");
      await remarks.fill("Continue the recorded follow-up actions and review progress at the next team meeting.");
      await remarks.scrollIntoViewIfNeeded();
      await shot(page, "im-assessment-remarks", { highlight: [page.locator(".team-assessment-remarks-form")], include: [modal(page)], pad: 16, aspect: 1.1 });
    }
    if (h.errors.length) throw new Error(h.errors.join("\n"));
    console.log(`Assessment screenshots complete for ${process.env.ROLE === "rm" ? "Investment Manager" : "Compliance Officer"}.`);
  } finally { await browser.close(); }
}

module.exports = generate;
if (require.main === module) generate().catch((error) => { console.error(error.message); process.exitCode = 1; });
