// Settings, User Guide and Help screenshots, using the shared fixture-only capture helpers.
module.exports = async (h) => {
  const { page, shot, sidebarShot, menu, modal, footerButton, closeModal, section } = h;
  const wait = () => page.waitForTimeout(800);
  const settingsItem = (key) => page.locator(`.settings-accordion-item[data-section="${key}"]`);
  const toggle = (key) => settingsItem(key).locator(".settings-accordion-toggle");
  const capture = async (name, options) => {
    const first = (options.include || options.highlight || [])[0];
    if (first?.scrollIntoViewIfNeeded) await first.scrollIntoViewIfNeeded();
    await shot(page, name, options);
  };
  const resetScroll = async () => {
    await page.locator(".dashboard-menus-section").evaluate((element) => { element.scrollTop = 0; });
    await wait();
  };

  await section("settings", async () => {
    await menu(page, "Dashboard");
    await sidebarShot(page, "settings-sidebar", "Settings");
    await menu(page, "Settings");
    const summary = page.locator(".settings-summary-row");
    await capture("settings-cards", { highlight: [summary], include: [summary], pad: 35, aspect: 2.5 });

    await capture("settings-personal", { highlight: [toggle("personal")], include: [toggle("language"), toggle("personal"), toggle("company")], pad: 50 });
    await toggle("personal").click();
    await wait();
    const personal = settingsItem("personal");
    const personalEdit = personal.getByRole("button", { name: "Edit Personal Information", exact: true });
    await capture("settings-personal-view", { highlight: [personal.locator(".settings-information-grid")], include: [personal], pad: 25 });
    await capture("settings-personal-edit", { highlight: [personalEdit], include: [personal], pad: 25 });
    await personalEdit.click();
    await wait();
    await page.locator("#editFullName").fill("Priya Raman");
    await page.locator("#editPhone").fill("+44 20 7946 0122");
    await capture("settings-personal-save", { highlight: [modal(page).locator(".mk-body"), footerButton(page, /^Cancel$/)], include: [modal(page)], pad: 20 });
    await capture("settings-personal-save-button", { highlight: [footerButton(page, /^Save Changes$/)], include: [modal(page)], pad: 20 });
    await closeModal();

    await capture("settings-password-open", { highlight: [toggle("password")], include: [toggle("password"), toggle("passkeys")], pad: 50 });
    await toggle("password").click();
    await wait();
    const passwordForm = page.locator(".profile-security-form");
    await page.locator("#currentPassword").fill("GuideOnlyOld1!");
    await page.locator("#newPassword").fill("GuideOnlyNew2!");
    await capture("settings-password-filled", { highlight: [page.locator("#currentPassword"), page.locator("#newPassword")], include: [toggle("password"), passwordForm], pad: 25 });
    await passwordForm.getByRole("button", { name: "Show new password", exact: true }).click();
    await capture("settings-password-show", { highlight: [passwordForm.getByRole("button", { name: "Hide new password", exact: true })], include: [passwordForm], pad: 25 });
    await passwordForm.getByRole("button", { name: "Hide new password", exact: true }).click();
    await capture("settings-password-save", { highlight: [passwordForm.getByRole("button", { name: "Change Password", exact: true })], include: [passwordForm], pad: 25 });

    await toggle("password").click();
    await wait();
    await capture("settings-passkey-open", { highlight: [toggle("passkeys")], include: [toggle("password"), toggle("passkeys"), toggle("appearance")], pad: 50 });
    await toggle("passkeys").click();
    await wait();
    for (const [sectionKey, prefix, value] of [["information", "settings-passkey", "4827"], ["documents", "settings-passkey2", "5268"]]) {
      const form = page.locator(`form[data-section-passkey="${sectionKey}"]`);
      await form.getByPlaceholder("Enter your current password", { exact: true }).fill("GuideOnlyCurrent1!");
      await form.getByPlaceholder("4 digits", { exact: true }).fill(value);
      await form.getByPlaceholder("Repeat 4 digits", { exact: true }).fill(value);
      await capture(`${prefix}-filled`, { highlight: [form.locator(".settings-passkey-grid")], include: [form], pad: 25 });
      const change = form.getByRole("button", { name: sectionKey === "information" ? "Change Pass Key 1" : "Change Pass Key 2", exact: true });
      await change.click();
      await form.getByRole("status").filter({ hasText: "Pass key changed successfully" }).waitFor();
      await capture(`${prefix}-save`, { highlight: [change, form.getByRole("status")], include: [form], pad: 25 });
    }

    await toggle("passkeys").click();
    await wait();
    await capture("settings-appearance", { highlight: [toggle("appearance")], include: [toggle("passkeys"), toggle("appearance")], pad: 45 });
    await toggle("appearance").click();
    await wait();
    await capture("settings-darkmode", { highlight: [settingsItem("appearance").getByRole("switch")], include: [settingsItem("appearance")], pad: 40 });
    await toggle("appearance").click();
    await wait();

    await capture("settings-language", { highlight: [toggle("language")], include: [toggle("language"), toggle("personal")], pad: 45 });
    await toggle("language").click();
    await wait();
    const language = page.locator(".settings-language");
    const languageTrigger = language.locator(".settings-language-trigger");
    await capture("settings-language-box", { highlight: [languageTrigger], include: [settingsItem("language")], pad: 25 });
    await languageTrigger.click();
    await wait();
    await capture("settings-language-list", { highlight: [page.locator(".settings-language-options")], include: [settingsItem("language")], pad: 30 });
    await languageTrigger.focus();
    if (await page.locator(".settings-language-options").count()) await languageTrigger.click();
    await wait();
    await toggle("company").scrollIntoViewIfNeeded();
    if (await toggle("company").getAttribute("aria-expanded") !== "true") await toggle("company").press("Enter");
    await page.waitForFunction(() => document.querySelector('[data-section="company"] .settings-accordion-toggle')?.getAttribute("aria-expanded") === "true");
    await wait();
    await settingsItem("company").getByText("Company information is unavailable.", { exact: false }).waitFor();
    if (!(await settingsItem("company").getByRole("button", { name: "Edit Company Information", exact: true }).isDisabled())) throw new Error("RM company Edit unexpectedly available");
    await capture("settings-company-unavailable", { highlight: [settingsItem("company").locator(".settings-unavailable"), settingsItem("company").getByRole("button", { name: "Edit Company Information", exact: true })], include: [settingsItem("company")], pad: 30 });
  });

  await section("guide", async () => {
    await menu(page, "Dashboard");
    await sidebarShot(page, "guide-sidebar", "User Guide");
    await menu(page, "User Guide");
    const input = page.getByRole("combobox", { name: "Search for a topic", exact: true });
    await input.click();
    await wait();
    const suggestions = page.locator(".user-guide-suggestions");
    await capture("guide-search", { highlight: [input, suggestions], include: [page.locator(".user-guide-panel")], pad: 30 });
    await input.fill("register client");
    await wait();
    await capture("guide-results", { highlight: [suggestions], include: [input, suggestions], pad: 70 });
    await suggestions.locator('[data-log-title="User Guide: open How to register a client right away"]').click();
    await wait();
    await capture("guide-clear", { highlight: [page.locator(".user-guide-clear")], include: [page.locator(".user-guide-panel")], pad: 30 });
    await page.locator(".user-guide-clear").click();
    await page.keyboard.press("Escape");
    await capture("guide-featured", { highlight: [page.locator(".user-guide-tags")], include: [page.locator(".user-guide-panel")], pad: 30 });
    await page.locator(".user-guide-tags").getByRole("button", { name: "Add client", exact: true }).click();
    await page.locator(".user-guide-shot img").waitFor();
    await wait();
    const viewer = page.locator(".user-guide-viewer").filter({ has: page.locator(".user-guide-topic-title") });
    // The visible viewer header has an ID; avoid depending on the user's topic text.
    const topicViewer = page.locator(".user-guide-viewer").filter({ has: page.locator("#user-guide-topic-title") });
    await capture("guide-topic", { highlight: [page.locator(".user-guide-instruction")], include: [topicViewer], pad: 20 });
    await capture("guide-next", { highlight: [page.locator(".user-guide-next"), page.locator(".user-guide-back")], include: [page.locator(".user-guide-instruction")], pad: 35 });
    await capture("guide-dots", { highlight: [page.locator(".user-guide-dots")], include: [topicViewer], pad: 20 });
    await resetScroll();
  });

  await section("help", async () => {
    await menu(page, "Dashboard");
    await sidebarShot(page, "help-sidebar", "Help");
    await menu(page, "Help");
    const search = page.locator(".compliance-help-search-field input");
    const searchPanel = page.locator(".compliance-help-search-panel");
    await capture("help-search", { highlight: [search], include: [searchPanel], pad: 25, aspect: 3 });
    await search.fill("password");
    await wait();
    const firstSection = page.locator(".compliance-help-section").first();
    await capture("help-results", { highlight: [searchPanel], include: [searchPanel, firstSection.locator(".compliance-help-section-header")], pad: 35 });
    await capture("help-clear", { highlight: [page.locator(".compliance-help-clear").first()], include: [searchPanel], pad: 35 });
    await page.locator(".compliance-help-clear").first().click();
    await wait();
    const index = page.locator(".compliance-help-index");
    await capture("help-index", { highlight: [index], include: [index], pad: 30, aspect: 1.3 });
    const sectionHeader = page.locator(".compliance-help-section-header").first();
    await capture("help-open-section", { highlight: [sectionHeader.locator(".compliance-help-open:not(.compliance-help-guide)")], include: [sectionHeader], pad: 40, aspect: 2.4 });
    await capture("help-go-guide", { highlight: [sectionHeader.locator(".compliance-help-guide")], include: [sectionHeader], pad: 40, aspect: 2.4 });

    const magnifier = page.locator(".compliance-help-magnifier");
    await magnifier.click();
    await wait();
    const text = page.locator(".compliance-help-function p").first();
    await text.scrollIntoViewIfNeeded();
    const bounds = await text.boundingBox();
    await page.mouse.move(bounds.x + Math.min(bounds.width / 2, 220), bounds.y + 12);
    await page.locator(".help-reading-lens").waitFor({ state: "visible" });
    await capture("help-magnifier", { highlight: [magnifier], include: [text, page.locator(".help-reading-lens"), magnifier], pad: 30 });
    await page.keyboard.press("Escape");
    await page.locator(".compliance-help-articles").evaluate((element) => { element.scrollTop = 650; });
    await wait();
    const backToTop = page.locator(".compliance-help-back-to-top");
    await backToTop.waitFor({ state: "visible" });
    await capture("help-back-to-top", { highlight: [backToTop], include: [page.locator(".compliance-help-floating-actions")], pad: 130, aspect: 1.2 });
    await backToTop.click();
    await wait();
  });
};
