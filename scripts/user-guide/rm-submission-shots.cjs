// Investment Manager submission guide screenshots. All requests use lib.cjs fixtures.
module.exports = async (h) => {
  const { page, state, shot, sidebarShot, menu, modal, footerButton, closeModal,
    searchInput, filterBar, row, rowAction, shotPagination, section } = h;
  const home = async () => menu(page, "Dashboard");
  const pause = (ms = 400) => page.waitForTimeout(ms);
  const typeKey = async (digits) => {
    for (const digit of digits) await page.locator(".pk-pad").getByRole("button", { name: digit, exact: true }).click();
  };
  const top = async () => {
    await page.locator(".management-table-heading").first().scrollIntoViewIfNeeded();
    await pause();
  };
  const capture = async (name, target, include = [modal(page)]) => shot(page, name, { highlight: [target], include, pad: 24 });
  const unlock = async (prefix, sectionName, label) => {
    state.defaultKeys[sectionName] = false;
    await home();
    await sidebarShot(page, `${prefix}-sidebar`, label);
    await menu(page, label);
    await page.locator(".pk-pad").waitFor();
    await shot(page, `${prefix}-keypad`, { include: [modal(page)], pad: 12 });
    await typeKey("1234");
    await footerButton(page, /^Enter$/).click();
    await page.locator(".pk-error").waitFor();
    await capture(`${prefix}-keypad-error`, page.locator(".pk-error"));
    await typeKey("4827");
    await capture(`${prefix}-keypad-typed`, page.locator(".pk-slots"));
    if (prefix === "info") {
      await shot(page, "info-keypad-clear", { highlight: [page.locator(".pk-pad").getByRole("button", { name: "Clear", exact: true }), page.locator(".pk-pad").getByRole("button", { name: "Delete last digit" })], include: [modal(page)], pad: 12 });
    }
    await capture(`${prefix}-keypad-cancel`, footerButton(page, /^Cancel$/));
    await capture(`${prefix}-keypad-enter`, footerButton(page, /^Enter$/));
    await footerButton(page, /^Enter$/).click();
    await page.locator(".pk-pad").waitFor({ state: "detached" });
    await pause(1500);
  };
  const defaultKey = async (prefix, sectionName, label) => {
    await home();
    state.defaultKeys[sectionName] = true;
    await menu(page, label);
    await page.locator(".pk-default-notice").waitFor();
    await shot(page, `${prefix}-default-keypad`, { include: [modal(page)], highlight: [page.locator(".pk-default-notice")], pad: 12 });
    await capture(`${prefix}-default-settings`, page.getByRole("button", { name: "Go to Settings", exact: true }));
    // Follow the real navigation without mutating an account or photographing another section's assets.
    await page.getByRole("button", { name: "Go to Settings", exact: true }).click();
    await pause(1400);
    await page.locator('[data-section="passkeys"] .settings-accordion-toggle[aria-expanded="true"]').waitFor();
    state.defaultKeys[sectionName] = false;
  };

  await section("information", async () => {
    await unlock("info", "information", "Client Information");
    await page.locator(".sub-acc").first().waitFor();
    await shot(page, "info-list", { include: [page.locator(".sub-list-heading"), page.locator(".sub-acc").first(), page.locator(".sub-acc").nth(1)], highlight: [page.locator(".sub-acc").first()], pad: 24, aspect: 2.5 });
    await shot(page, "info-field", { highlight: [filterBar()[0]], include: filterBar(), pad: 35, aspect: 2.2 });
    await searchInput().fill("Isabella"); await pause();
    await shot(page, "info-search", { highlight: filterBar(), include: [...filterBar(), page.locator(".sub-acc").first()], pad: 24, aspect: 2.2 });
    await searchInput().fill(""); await pause();
    await shotPagination("info-pagination");
    await top();
    await searchInput().fill("Isabella"); await pause();
    const acc = page.locator(".sub-acc").first();
    const head = acc.locator(".sub-acc-head");
    const latest = acc.getByRole("button", { name: "View latest submission", exact: true });
    await capture("info-latest-button", latest, [head]);
    await latest.click(); await pause(700);
    await shot(page, "info-view-modal", { include: [modal(page)], pad: 12 });
    await capture("info-view-close", footerButton(page, /^Close$/));
    await closeModal();
    await capture("info-expand", acc.locator(".sub-acc-toggle"), [head]);
    await acc.locator(".sub-acc-toggle").click(); await pause(1000);
    const phases = acc.locator(".sub-acc-card");
    await phases.scrollIntoViewIfNeeded();
    await shot(page, "info-phases", { highlight: [phases], include: [phases], pad: 18, aspect: 2.3 });
    const view = acc.locator(".sub-phase").first().getByRole("button", { name: /View/ });
    await capture("info-view-button", view, [phases]);
    await view.click(); await pause(700);
    // This modal is the one-phase view used in both the phase and latest-submission guides.
    await shot(page, "info-view-modal", { include: [modal(page)], pad: 12 });
    await capture("info-view-close", footerButton(page, /^Close$/));
    await closeModal();
    await defaultKey("info", "information", "Client Information");
  });

  await section("documents", async () => {
    state.documentsFailure = false;
    state.previewFailure = false;
    await unlock("docs", "documents", "Client Documents");
    await page.locator("tbody tr").first().waitFor();
    await shot(page, "docs-list", { include: [page.locator("thead"), page.locator("tbody tr").first(), page.locator("tbody tr").nth(3)], highlight: [page.locator("tbody tr").first()], pad: 24, aspect: 2.6 });
    await shot(page, "docs-field", { highlight: [filterBar()[0]], include: filterBar(), pad: 35, aspect: 2.2 });
    await searchInput().fill("Isabella"); await pause();
    await shot(page, "docs-search", { highlight: filterBar(), include: [...filterBar(), page.locator("tbody tr").first()], pad: 24, aspect: 2.2 });
    await searchInput().fill(""); await pause();
    await shotPagination("docs-pagination");
    await top();
    await searchInput().fill("Isabella"); await pause();
    const client = row("Isabella");
    const review = client.getByRole("button", { name: /Review/ });
    await rowAction("docs-review-button", review, client);
    await review.click(); await pause(600);
    const unavailable = page.locator(".submitted-documents-option").filter({ hasText: "Unavailable" }).first();
    if (await unavailable.count()) await unavailable.locator("input").check({ force: true });
    await shot(page, "docs-review-modal", { include: [modal(page)], pad: 12 });
    await capture("docs-review-close", footerButton(page, /^Close$/));
    const proof = page.locator(".submitted-documents-option").filter({ hasText: "Proof of address" }).first();
    await proof.locator("input").check({ force: true }); await pause();
    await capture("docs-select", proof);
    await capture("docs-viewdoc", footerButton(page, /^View Doc$/));
    await footerButton(page, /^View Doc$/).click(); await pause(800);
    await page.locator(".submitted-documents-image-preview img").waitFor();
    await page.locator(".submitted-documents-image-preview img").evaluate((img) => img.complete ? Promise.resolve() : new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; }));
    await shot(page, "docs-viewer", { include: [modal(page)], pad: 12 });
    const openDocument = modal(page).getByRole("link", { name: "Open Document", exact: true });
    await capture("docs-open-document", openDocument);
    const back = footerButton(page, /^Back to Documents$/);
    await capture("docs-back", back);
    await back.click(); await pause(400);
    state.previewFailure = true;
    await page.locator(".submitted-documents-option").filter({ hasText: "Onboarding notes.txt" }).locator("input").check({ force: true });
    await footerButton(page, /^View Doc$/).click();
    const retryPreview = modal(page).getByRole("button", { name: "Retry Preview", exact: true });
    await retryPreview.waitFor();
    await capture("docs-retry-preview", retryPreview);
    state.previewFailure = false;
    await retryPreview.click();
    await page.locator(".submitted-documents-text-preview").waitFor();
    await footerButton(page, /^Back to Documents$/).click(); await pause();
    await closeModal();
    // A fresh section visit reproduces the list failure; Retry then loads the fixture records.
    await home(); state.documentsFailure = true;
    await menu(page, "Client Documents"); await page.locator(".pk-pad").waitFor();
    await typeKey("4827"); await footerButton(page, /^Enter$/).click();
    const retryList = page.getByRole("button", { name: "Retry", exact: true });
    await retryList.waitFor(); await pause(1400);
    await shot(page, "docs-load-retry", { include: [page.locator(".submitted-documents-load-error"), page.locator(".management-table-heading")], highlight: [retryList], pad: 24, aspect: 2 });
    state.documentsFailure = false;
    await retryList.click(); await page.locator("tbody tr").first().waitFor(); await pause(1400);
    await defaultKey("docs", "documents", "Client Documents");
  });
};
