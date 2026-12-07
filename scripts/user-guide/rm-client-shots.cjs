// Client-management screenshots for the Investment Manager guide. All requests use fixture data.
module.exports = async (h) => {
  const {
    page, state, shot, sidebarShot, menu, modal, footerButton, closeModal,
    searchInput, filterBar, row, rowAction, shotPagination, section,
  } = h;
  const activeModal = () => page.locator(".mk-card").last();
  const activeFooter = (name) => activeModal().locator(".mk-footer").getByRole("button", { name }).first();
  const settle = () => page.waitForTimeout(500);
  const clearSearch = async () => { await searchInput().fill(""); await settle(); };
  const deleteFlow = async (prefix, target) => {
    await target.getByRole("button", { name: /^Delete$/ }).click();
    await settle();
    await shot(page, `${prefix}-delete-modal`, { include: [modal(page)], pad: 10 });
    const password = page.getByPlaceholder("Your password");
    await password.fill("GuideOnly4827!");
    await shot(page, `${prefix}-delete-password`, { highlight: [password], include: [modal(page)], pad: 30 });
    await shot(page, `${prefix}-delete-confirm`, {
      highlight: [footerButton(page, /^Delete$/)], include: [modal(page).locator(".mk-footer")], pad: 60,
    });
    await closeModal();
  };
  const tableSearch = async (prefix, term) => {
    await shot(page, `${prefix}-field`, { highlight: [filterBar()[0]], include: filterBar(), pad: 50, aspect: 2.2 });
    await searchInput().fill(term);
    await settle();
    await shot(page, `${prefix}-search`, { highlight: filterBar(), include: filterBar(), pad: 50, aspect: 2.2 });
  };
  const futureDate = () => {
    const scheduled = state.clients.find((client) => client.status === "scheduled");
    return new Date(new Date(scheduled.scheduledRegistrationAt).getTime() + 10 * 86400000).toISOString().slice(0, 10);
  };
  const fillLocation = async (card, screenshotName) => {
    const country = card.getByPlaceholder("Search a country");
    await country.fill("Germany");
    await card.locator(".mk-select-item").filter({ has: page.getByText("Germany", { exact: true }) }).click();
    const city = card.getByPlaceholder("Search a city");
    await city.fill("Berlin");
    await settle();
    if (screenshotName) await shot(page, screenshotName, {
      highlight: [country, city, card.locator(".mk-select-list")], include: [card], pad: 10,
    });
    await card.locator(".mk-select-item", { hasText: /^Berlin$/ }).click();
  };
  const fillScheduleTime = async (card) => {
    await card.locator('input[type="date"]').fill(futureDate());
    await card.locator('input[type="time"]').fill("14:30");
    await settle();
  };

  await section("clients", async () => {
    await menu(page, "Dashboard");
    await sidebarShot(page, "clients-sidebar", "Clients");
    await menu(page, "Clients");
    await shotPagination("client-pagination");
    const add = page.getByRole("button", { name: /Add Client/ });
    await add.scrollIntoViewIfNeeded();
    await shot(page, "client-add-button", {
      highlight: [add], include: [add, page.locator("thead th").last()], pad: 150,
    });
    await add.click();
    await settle();
    await shot(page, "client-add-modal", { include: [modal(page)], pad: 10 });
    const fullName = page.getByPlaceholder("Enter full name");
    const email = page.getByPlaceholder("Enter email address");
    const phone = page.getByPlaceholder("Enter phone number");
    await fullName.fill("Frances Langley");
    await email.fill("frances.langley@example.com");
    await phone.fill("+44 7700 900177");
    await shot(page, "client-add-filled", { highlight: [fullName, email, phone], include: [modal(page)], pad: 10 });
    const remarks = page.getByPlaceholder("Add any relevant remarks about this client...");
    await remarks.fill("Referred by an existing client; documents are ready for review.");
    await shot(page, "client-add-remarks", {
      highlight: [modal(page).locator("select"), remarks], include: [modal(page)], pad: 10,
    });
    await shot(page, "client-add-save", {
      highlight: [footerButton(page, /^Save$/)], include: [modal(page).locator(".mk-footer")], pad: 60,
    });
    await closeModal();

    await tableSearch("client", "Isabella");
    const client = row("Isabella");
    await rowAction("client-edit-button", client.getByRole("button", { name: /^Edit$/ }), client);
    await client.getByRole("button", { name: /^Edit$/ }).click();
    await settle();
    await shot(page, "client-edit-modal", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    const newPassword = page.getByPlaceholder("Leave blank to keep current", { exact: true });
    await newPassword.fill("GuideOnlyNew4827!");
    await shot(page, "client-edit-password", {
      highlight: [newPassword, modal(page).getByRole("button", { name: /^Show password$/ })],
      include: [modal(page)], pad: 10,
    });
    await shot(page, "client-edit-save", {
      highlight: [footerButton(page, /Save Changes/)], include: [modal(page).locator(".mk-footer")], pad: 60,
    });
    await closeModal();
    await rowAction("client-info-button", client.getByRole("button", { name: /^Info$/ }), client);
    await client.getByRole("button", { name: /^Info$/ }).click();
    await settle();
    await shot(page, "client-info-modal", { include: [modal(page)], pad: 10 });
    await closeModal();
    await rowAction("client-email-button", client.getByRole("button", { name: /^Email$/ }), client);
    await rowAction("client-delete-button", client.getByRole("button", { name: /^Delete$/ }), client);
    await deleteFlow("client", client);

    await searchInput().fill("Lydia");
    await settle();
    const scheduled = row("Lydia");
    await rowAction("client-schedule-button", scheduled.getByRole("button", { name: /^Info$/ }), scheduled);
    await scheduled.getByRole("button", { name: /^Info$/ }).click();
    await settle();
    await shot(page, "client-schedule-modal", { include: [modal(page)], pad: 10 });
    await closeModal();
    await clearSearch();
  });

  await section("registry", async () => {
    await menu(page, "Dashboard");
    await sidebarShot(page, "registry-sidebar", "Awaiting Registry");
    await menu(page, "Awaiting Registry");
    await shotPagination("registry-pagination");
    await searchInput().scrollIntoViewIfNeeded();
    await shot(page, "registry-list", {
      highlight: [page.locator("tbody")], include: [page.locator("thead"), page.locator("tbody")], pad: 20, aspect: 3,
    });
    await tableSearch("registry", "Grace");
    const client = row("Grace");
    await client.getByRole("button", { name: /^Info$/ }).click();
    await settle();
    await shot(page, "registry-info-modal", { include: [modal(page)], pad: 10 });
    await closeModal();
    await rowAction("registry-edit-button", client.getByRole("button", { name: /^Edit$/ }), client);
    await client.getByRole("button", { name: /^Edit$/ }).click();
    await settle();
    await shot(page, "registry-edit-modal", {
      highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10,
    });
    await shot(page, "registry-edit-save", {
      highlight: [footerButton(page, /Save Changes/)], include: [modal(page).locator(".mk-footer")], pad: 60,
    });
    await closeModal();
    await rowAction("registry-delete-button", client.getByRole("button", { name: /^Delete$/ }), client);
    await deleteFlow("registry", client);
    await rowAction("registry-register-button", client.getByRole("button", { name: /^Register$/ }), client);
    await client.getByRole("button", { name: /^Register$/ }).click();
    await settle();
    await shot(page, "registry-choice-now", {
      highlight: [footerButton(page, /^Register now$/)], include: [modal(page)], pad: 10,
    });
    await shot(page, "registry-choice-schedule", {
      highlight: [footerButton(page, /^Schedule onboarding$/)], include: [modal(page)], pad: 10,
    });
    await footerButton(page, /^Register now$/).click();
    await settle();
    await shot(page, "registry-register-form", {
      highlight: [modal(page).getByPlaceholder("Username", { exact: true })], include: [modal(page)], pad: 10,
    });
    await modal(page).getByPlaceholder("Username", { exact: true }).fill("grace.guide");
    await modal(page).getByPlaceholder("Password (min 8 characters)", { exact: true }).fill("GuideOnly4827!");
    await shot(page, "registry-register-filled", { highlight: [modal(page).locator(".mk-body")], include: [modal(page)], pad: 10 });
    await shot(page, "registry-register-submit", {
      highlight: [footerButton(page, /^Register and send email$/)], include: [modal(page)], pad: 10,
    });
    await closeModal();

    await client.getByRole("button", { name: /^Register$/ }).click();
    await settle();
    await footerButton(page, /^Schedule onboarding$/).click();
    await settle();
    const schedule = activeModal();
    await shot(page, "registry-schedule-modal", { include: [schedule], pad: 10 });
    await schedule.getByPlaceholder("Username", { exact: true }).fill("grace.guide");
    await schedule.getByPlaceholder("Password (min 8 characters)", { exact: true }).fill("GuideOnly4827!");
    await fillLocation(schedule, "registry-schedule-location");
    await fillScheduleTime(schedule);
    await shot(page, "registry-schedule-filled", {
      highlight: [schedule.locator('input[type="date"]'), schedule.locator('input[type="time"]')],
      include: [schedule], pad: 10,
    });
    await shot(page, "registry-schedule-continue", {
      highlight: [activeFooter(/^Continue$/)], include: [schedule], pad: 10,
    });
    await activeFooter(/^Continue$/).click();
    await settle();
    await shot(page, "registry-schedule-confirm", { include: [activeModal()], pad: 10 });
    await shot(page, "registry-schedule-change-time", {
      highlight: [activeFooter(/^Change time$/)], include: [activeModal()], pad: 10,
    });
    await activeFooter(/^Change time$/).click();
    await settle();
    await activeFooter(/^Continue$/).click();
    await settle();
    await shot(page, "registry-schedule-submit", {
      highlight: [activeFooter(/^Confirm and schedule$/)], include: [activeModal()], pad: 10,
    });
    await closeModal();
    await clearSearch();
  });

  await section("scheduled", async () => {
    await menu(page, "Dashboard");
    await sidebarShot(page, "scheduled-sidebar", "Scheduled");
    await menu(page, "Scheduled");
    await shotPagination("sched-pagination");
    await tableSearch("sched", "Lydia");
    const client = row("Lydia");
    await rowAction("sched-details-button", client.getByRole("button", { name: /^Details$/ }), client);
    await client.getByRole("button", { name: /^Details$/ }).click();
    await settle();
    await shot(page, "sched-details-modal", { include: [modal(page)], pad: 10 });
    const credentials = modal(page).locator(".mk-panel").filter({ has: page.getByText("Username", { exact: true }) }).first();
    await shot(page, "sched-credentials", { highlight: [credentials], include: [modal(page)], pad: 10 });
    const copyUsername = modal(page).getByRole("button", { name: "Copy username", exact: true });
    const copyPassword = modal(page).getByRole("button", { name: "Copy password", exact: true });
    await shot(page, "sched-copy-username", { highlight: [copyUsername], include: [credentials], pad: 60, aspect: 1.8 });
    await modal(page).getByRole("button", { name: /^Show$/ }).click();
    await settle();
    await shot(page, "sched-password-shown", {
      highlight: [modal(page).getByRole("button", { name: /^Hide$/ })], include: [credentials], pad: 60, aspect: 1.8,
    });
    await shot(page, "sched-copy-password", { highlight: [copyPassword], include: [credentials], pad: 60, aspect: 1.8 });
    await modal(page).getByRole("button", { name: /^Hide$/ }).click();
    await shot(page, "sched-edit-schedule", {
      highlight: [footerButton(page, /^Edit schedule$/)], include: [modal(page)], pad: 10,
    });
    await footerButton(page, /^Edit schedule$/).click();
    await settle();
    const edit = activeModal();
    await fillLocation(edit);
    await fillScheduleTime(edit);
    await shot(page, "sched-reschedule-form", {
      highlight: [edit.locator('input[type="date"]'), edit.locator('input[type="time"]'), activeFooter(/^Continue$/)],
      include: [edit], pad: 10,
    });
    await activeFooter(/^Continue$/).click();
    await settle();
    await shot(page, "sched-reschedule-confirm", { include: [activeModal()], pad: 10 });
    await shot(page, "sched-reschedule-save", {
      highlight: [activeFooter(/^Confirm and schedule$/)], include: [activeModal()], pad: 10,
    });
    await closeModal();
    await closeModal();
    await rowAction("sched-delete-button", client.getByRole("button", { name: /^Delete$/ }), client);
    await deleteFlow("sched", client);
    await clearSearch();
  });
};
