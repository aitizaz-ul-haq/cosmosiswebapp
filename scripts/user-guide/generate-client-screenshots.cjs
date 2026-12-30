// Capture the client guide from an isolated Next preview with all API traffic mocked.
// BASE=http://localhost:3107 GUIDE_JWT_SECRET=<preview-only-secret>
// NODE_PATH=<external-playwright-core-and-sharp>/node_modules node scripts/user-guide/generate-client-screenshots.cjs
// ONLY=dashboard,onboarding,submissions,documents,guide,help limits capture families.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const sharp = require("sharp");
const fx = require("./client-fixtures.cjs");
const BASE = process.env.BASE || "http://localhost:3107";
const OUT = process.env.OUT || path.join(__dirname, "../../public/images/user-guide/client");
const VIEW = { width: 1800, height: 1100 };
const ONLY = new Set((process.env.ONLY || "").split(",").filter(Boolean));
const wanted = (section) => !ONLY.size || ONLY.has(section);
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

// A small generated PDF keeps all preview traffic inside the fixture. This is a
// document payload, not a screenshot; screenshot assets always come from the app.
function samplePdf() {
  const stream = "BT /F1 18 Tf 40 150 Td (Example client guide document) Tj ET";
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 220] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let source = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(source)); source += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(source);
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  source += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  source += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(source);
}

async function open(viewport = VIEW) {
  if (!process.env.GUIDE_JWT_SECRET && !process.env.GUIDE_TOKEN) throw new Error("Provide a token or dummy JWT secret belonging only to an isolated preview.");
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const state = { user: structuredClone(fx.me), profile: fx.profileAtPhase(), documents: [structuredClone(fx.document)],
    requests: [], unexpected: [], errors: [], canUpload: true, documentsFailure: false, uploadFailure: false, previewFailure: false };
  const snapshot = () => { fx.bindDocuments(state.profile, state.documents); return fx.snapshot(state.profile); };
  const token = process.env.GUIDE_TOKEN || require("jsonwebtoken").sign({ id: fx.me.id, username: fx.me.username, role: "client", companyId: fx.me.companyId }, process.env.GUIDE_JWT_SECRET, { expiresIn: "2h" });
  await context.addCookies([{ name: "token", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  // Captures are written to this checkout, while Next runs in a separate preview copy.
  // Serve newly generated guide images here so screenshots of the guide itself show them.
  await context.route("**/images/user-guide/client/*.webp", (route) => {
    const filename = path.basename(new URL(route.request().url()).pathname);
    const file = path.join(OUT, filename);
    return fs.existsSync(file)
      ? route.fulfill({ status: 200, contentType: "image/webp", body: fs.readFileSync(file) })
      : route.fulfill({ status: 404, body: "Guide capture not generated yet" });
  });
  // Route the context so even new document tabs cannot reach live API handlers.
  await context.route("**/api/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const method = request.method();
    state.requests.push({ pathname, method });
    if (pathname === "/api/me") {
      if (method === "PATCH") Object.assign(state.user, JSON.parse(request.postData() || "{}"));
      return json(route, { success: true, user: state.user });
    }
    if (pathname === "/api/clients/me") { snapshot(); return json(route, fx.responseFor(state.profile)); }
    if (pathname === "/api/client-onboarding/activity" && method === "POST") return json(route, { success: true, recorded: true });
    if (pathname === "/api/client-onboarding") {
      try {
        snapshot();
        if (method === "PATCH") fx.save(state.profile, JSON.parse(request.postData() || "{}"));
        return json(route, snapshot());
      } catch (error) { return json(route, { error: error.message, code: error.code, ...error.details }, error.status || 500); }
    }
    if (pathname === "/api/me/preferences") {
      Object.assign(state.user.preferences, JSON.parse(request.postData() || "{}"));
      return json(route, { success: true, preferences: state.user.preferences });
    }
    if (pathname === "/api/me/change-password") return json(route, { success: true });
    if (pathname === "/api/client-documents/mine") return state.documentsFailure
      ? json(route, { error: "Unable to load your documents." }, 503)
      : json(route, { documents: state.documents, canUpload: state.canUpload,
        documentCount: state.documents.length,
        knownSizeBytes: state.documents.reduce((sum, document) => sum + (document.sizeBytes || 0), 0),
        totalSizeBytes: state.documents.some((document) => document.sizeBytes == null) ? null : state.documents.reduce((sum, document) => sum + document.sizeBytes, 0),
        unknownSizeCount: state.documents.filter((document) => document.sizeBytes == null).length });
    if (pathname === "/api/client-documents/upload") {
      if (state.uploadFailure) return json(route, { error: "Unable to upload this document. Please try again." }, 503);
      const uploaded = { ...fx.document, id: "64a000000000000000000202", name: "passport-notes.txt", sizeBytes: 1024,
        url: "/api/client-documents/file/64a000000000000000000202", uploadedAt: fx.NOW.toISOString(), category: "Identity" };
      state.documents.push(uploaded);
      snapshot();
      return json(route, { success: true, document: uploaded, documents: state.documents });
    }
    if (pathname.startsWith("/api/client-documents/file/")) {
      if (state.previewFailure) return route.fulfill({ status: 503, contentType: "text/plain", body: "Example preview temporarily unavailable." });
      const document = state.documents.find((item) => item.url === pathname);
      if (document?.mimeType === "image/png") return route.fulfill({ status: 200, contentType: "image/png", body: fs.readFileSync(path.join(__dirname, "sample-document.png")) });
      if (document?.mimeType === "application/pdf") return route.fulfill({ status: 200, contentType: "application/pdf", body: request.method() === "HEAD" ? Buffer.alloc(0) : samplePdf() });
      return route.fulfill({ status: 200, contentType: "text/plain", body: "Invented example document for the client guide. No personal data." });
    }
    if (["/api/log", "/api/log/batch", "/api/logout"].includes(pathname)) return json(route, { success: true });
    state.unexpected.push({ pathname, method });
    return json(route, { error: "Unexpected fixture request" }, 404);
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => state.errors.push(error.message));
  await page.clock.setFixedTime(fx.NOW);
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await page.locator(".menu-options").first().waitFor({ timeout: 120000 });
  await page.locator(".dashboard-page-view[inert]").waitFor({ state: "hidden", timeout: 20000 }).catch(() => {});
  return { browser, context, page, state };
}

const sidebarItem = (page, label) => page.locator(".menu-options", { hasText: new RegExp(`^\\s*${label}\\s*$`) }).first();
async function menu(page, label) {
  const item = sidebarItem(page, label);
  if (await item.evaluate((element) => element.classList.contains("is-nested"))) {
    const header = page.locator(".menu-group").filter({ has: item }).locator(".menu-group-header");
    if (await header.getAttribute("aria-expanded") !== "true") {
      await header.click();
      await page.waitForTimeout(350);
    }
  }
  await item.click();
  await page.waitForTimeout(1100);
  await page.locator(".dashboard-page-view[inert]").waitFor({ state: "hidden", timeout: 20000 });
}

async function shot(page, name, target, { include = target, pad = 28, aspect = 1.6 } = {}) {
  fs.mkdirSync(OUT, { recursive: true });
  const targets = Array.isArray(target) ? target : [target];
  const includes = Array.isArray(include) ? include : [include];
  const boxes = await Promise.all(targets.map((item) => item.first().boundingBox()));
  const frame = await Promise.all(includes.map((item) => typeof item.boundingBox === "function" ? item.first().boundingBox() : item));
  if ([...boxes, ...frame].some((box) => !box)) throw new Error(`Invisible screenshot target: ${name}`);
  await page.evaluate((rectangles) => {
    document.querySelectorAll(".__clientGuideHighlight").forEach((node) => node.remove());
    rectangles.forEach((box) => {
      const node = document.createElement("div");
      node.className = "__clientGuideHighlight";
      node.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;left:${box.x - 4}px;top:${box.y - 4}px;width:${box.width + 8}px;height:${box.height + 8}px;border:3px solid #ff7a1a;border-radius:10px;box-shadow:0 0 0 4px #ff7a1a25`;
      document.body.appendChild(node);
    });
  }, boxes);
  const minX = Math.min(...frame.map((b) => b.x)); const minY = Math.min(...frame.map((b) => b.y));
  const maxX = Math.max(...frame.map((b) => b.x + b.width)); const maxY = Math.max(...frame.map((b) => b.y + b.height));
  const viewport = page.viewportSize();
  let width = maxX - minX + pad * 2; let height = maxY - minY + pad * 2;
  if (width / height < aspect) width = height * aspect; else height = width / aspect;
  if (width > viewport.width) { width = viewport.width; height = width / aspect; }
  if (height > viewport.height) { height = viewport.height; width = height * aspect; }
  const x = Math.max(0, Math.min((minX + maxX - width) / 2, viewport.width - width));
  const y = Math.max(0, Math.min((minY + maxY - height) / 2, viewport.height - height));
  await page.waitForTimeout(150);
  const png = await page.screenshot({ clip: { x, y, width, height } });
  await sharp(png).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(OUT, `${name}.webp`));
  await page.evaluate(() => document.querySelectorAll(".__clientGuideHighlight").forEach((node) => node.remove()));
  console.log("shot", name);
}

async function sidebarShot(page, name, label) {
  const item = sidebarItem(page, label);
  await item.scrollIntoViewIfNeeded();
  const box = await item.boundingBox();
  await shot(page, name, item, { include: { x: 0, y: Math.max(0, box.y - 75), width: 262, height: box.height + 150 }, pad: 0, aspect: 1.25 });
}

async function generate() {
  const { browser, page, state } = await open();
  try {
    if (ONLY.has("sidebars")) {
      for (const [name, label] of [["dashboard-sidebar", "Dashboard"], ["onboarding-sidebar", "Onboarding"], ["submissions-sidebar", "Submitted Information"], ["docs-sidebar", "Submitted Documents"], ["settings-sidebar", "Settings"], ["guide-sidebar", "User Guide"], ["help-sidebar", "Help"]]) {
        await menu(page, label); await sidebarShot(page, name, label);
      }
      await menu(page, "Dashboard");
    }
    if (wanted("dashboard")) {
    const panel = (title) => page.locator(".dsh-panel", { has: page.getByRole("heading", { name: title, exact: true }) });
    await sidebarShot(page, "dashboard-sidebar", "Dashboard");
    await shot(page, "dashboard-cards", page.locator(".dsh-stats"));
    for (const [name, title] of [["dashboard-progress", "Onboarding Phase Progress"], ["dashboard-pending", "Pending Actions"], ["dashboard-recent", "Recent Submissions"], ["dashboard-profile", "Profile Completion"]]) {
      const element = panel(title); await element.scrollIntoViewIfNeeded(); await shot(page, name, element);
    }
    await shot(page, "top-search", page.locator(".dashboard-header-search"), { pad: 70 });
    await page.getByRole("searchbox", { name: "Search dashboard pages" }).fill("Onboarding");
    await shot(page, "top-search-results", page.locator(".dashboard-header-search"), { include: [page.locator(".dashboard-header-search"), page.locator("#dashboard-search-results")] });
    await page.getByRole("searchbox", { name: "Search dashboard pages" }).fill("");
    await shot(page, "top-icons", page.locator(".dashboard-header-actions"));
    await page.locator(".dashboard-header-notifications button").first().click();
    await shot(page, "top-notifications", page.locator(".dashboard-notifications-popover"), { include: [page.locator(".dashboard-notifications-popover"), page.locator(".dashboard-header-actions")] });
    await page.keyboard.press("Escape");
    await shot(page, "account-menu", page.locator(".dashboard-account-trigger").last(), { pad: 60 });
    await page.locator(".dashboard-account-trigger").last().click();
    await shot(page, "account-options", page.locator(".dashboard-account-dropdown"), { include: [page.locator(".dashboard-account-dropdown"), page.locator(".dashboard-account-trigger").last()] });
    await page.keyboard.press("Escape");
    await shot(page, "sidebar-toggle", page.locator(".dashboard-sidebar-toggle"), { include: { x: 0, y: 0, width: 290, height: 240 }, pad: 0 });
    await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click(); await page.waitForTimeout(400);
    await shot(page, "sidebar-collapsed", page.locator(".dashboard-sidebar-section"), { include: { x: 0, y: 0, width: 250, height: 800 }, pad: 0, aspect: 0.65 });
    await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
    }

    if (wanted("onboarding")) {
    await menu(page, "Onboarding");
    await sidebarShot(page, "onboarding-sidebar", "Onboarding");
    await shot(page, "onboarding-timeline", page.locator(".onb-timeline-scroll"));
    await page.locator("#onb-phase-trigger-1").click(); await page.waitForTimeout(1000);
    await shot(page, "onboarding-sections", page.locator("#onb-phase-details-1"), { include: [page.locator(".onb-timeline-scroll"), page.locator("#onb-phase-details-1")], aspect: 1.7 });
    await shot(page, "contact-manager", page.locator("#onb-phase-details-1").getByRole("link", { name: "Contact Investment Manager" }), { include: page.locator("#onb-phase-details-1 .onb-phase-detail-heading"), pad: 50 });
    await shot(page, "prerequisites-start", page.locator("#onb-phase-trigger-0"), { include: page.locator(".onb-timeline-scroll") });
    await page.locator("#onb-phase-trigger-0").click();
    await shot(page, "prerequisites-reader", page.locator(".onb-modal"));
    await page.locator(".onb-modal-body").evaluate((element) => { element.scrollTop = element.scrollHeight; element.dispatchEvent(new Event("scroll", { bubbles: true })); });
    await page.locator(".onb-modal-footer").getByRole("button", { name: "Next", exact: true }).click();
    await shot(page, "prerequisites-next", page.locator(".onb-modal"));
    await page.keyboard.press("Escape");
    for (let number = 1; number <= 6; number += 1) {
      // Each phase is reached through validated earlier saved phases. Remount
      // between examples so the app cannot retain a higher previous revision.
      state.profile = fx.profileAtPhase(number, state.documents);
      await menu(page, "Dashboard"); await menu(page, "Onboarding");
      if (await page.locator(`#onb-phase-trigger-${number}`).getAttribute("aria-expanded") !== "true") {
        await page.locator(`#onb-phase-trigger-${number}`).click(); await page.waitForTimeout(1000);
      }
      const start = page.locator(`#onb-start-phase-${number}`); await start.scrollIntoViewIfNeeded();
      await shot(page, `phase-${number}-start`, start, { include: page.locator(`#onb-phase-details-${number} .onb-phase-detail-heading`), pad: 40 });
      await start.click(); await page.waitForTimeout(400);
      await shot(page, `phase-${number}-form`, page.locator(".onb-modal"));
      if (number === 1) {
        await page.locator(".onb-modal-footer").getByRole("button", { name: "Next subsection", exact: true }).click();
        await page.getByText("Subsection 2 / 6", { exact: false }).waitFor();
        await shot(page, "phase-navigation", page.locator(".onb-modal-footer"), { include: page.locator(".onb-modal"), pad: 10 });
      }
      if (number === 6) {
        const uploads = page.locator(".onb-document-uploads");
        await uploads.scrollIntoViewIfNeeded();
        await shot(page, "documents-upload", uploads, { pad: 20 });
        await page.locator("#onboarding-document-files").setInputFiles({ name: "passport-notes.txt", mimeType: "text/plain", buffer: Buffer.from("Invented client guide document.") });
        await shot(page, "documents-selected", page.locator(".onb-upload-form"), { include: uploads, pad: 20 });
        await page.getByRole("button", { name: "Upload Documents", exact: true }).click();
        await page.getByText("1 document uploaded successfully.", { exact: true }).waitFor();
        await shot(page, "documents-uploaded", page.locator(".onb-uploaded-list"), { include: uploads, pad: 20 });
      }
      await page.keyboard.press("Escape");
    }
    }

    // The submitted pages open only after both reviews are complete. Keep the
    // normal in-progress persona above for onboarding and Phase 6 upload shots.
    if (wanted("submissions") || wanted("documents")) {
      state.documents = structuredClone(fx.reviewDocuments);
      state.profile = fx.profileAtPhase(7, state.documents);
      state.profile.status = "completed";
      state.profile.onboarding.status = "approved";
      state.profile.onboarding.approvedAt = fx.NOW.toISOString();
      state.canUpload = false;
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    }

    if (wanted("submissions")) {
    await menu(page, "Dashboard");
    await menu(page, "Submissions");
    await shot(page, "submissions-group", sidebarItem(page, "Submissions"), { include: page.locator(".menu-group"), pad: 30, aspect: 1.25 });
    await menu(page, "Submitted Information");
    await sidebarShot(page, "submissions-sidebar", "Submitted Information");
    await shot(page, "submissions-list", page.locator(".client-submissions-table-page"));
    await shot(page, "submissions-search", page.locator(".management-table-toolbar"), { pad: 50 });
    await page.locator(".sub-phase").first().getByRole("button", { name: "View", exact: true }).click();
    await shot(page, "submission-view", page.locator(".mk-card"));
    await shot(page, "submission-actions", page.locator(".mk-header-actions"), { include: page.locator(".mk-card"), pad: 10 });
    await page.keyboard.press("Escape");
    }

    if (wanted("documents")) {
      state.documents = structuredClone(fx.reviewDocuments);
      state.documentsFailure = false;
      state.previewFailure = false;
      await menu(page, "Submitted Documents");
      await sidebarShot(page, "docs-sidebar", "Submitted Documents");
      const choices = () => page.locator(".submitted-documents-inline-review");
      const option = (filename) => choices().locator("button.submitted-documents-option").filter({ hasText: filename });
      const choose = (filename) => option(filename).click();
      await choices().locator("button.submitted-documents-option").first().waitFor();
      await shot(page, "docs-list", page.locator(".submitted-documents-page"));
      await shot(page, "docs-review", choices());
      await shot(page, "docs-select", option(fx.document.name), { include: choices() });
      // Preserve the guide's image ID while capturing the direct on-page action.
      await shot(page, "docs-viewdoc", option(fx.document.name), { include: choices() });
      const modal = () => page.locator(".submitted-documents-overlay .mk-card");
      await choose(fx.document.name);
      await page.locator(".submitted-documents-text-preview").waitFor();
      await shot(page, "docs-text", modal());
      await shot(page, "docs-open", modal().getByRole("link", { name: "Open Document in New Tab", exact: true }), { include: modal() });
      const back = () => modal().getByRole("button", { name: "Back to Documents", exact: true });
      await shot(page, "docs-back", back(), { include: modal() });
      const readerOption = (filename) => modal().locator("[data-document-reader-id]").filter({ hasText: filename });
      await readerOption("sample-document.pdf").click();
      await page.locator(".submitted-documents-preview iframe").waitFor();
      await page.waitForTimeout(700);
      await shot(page, "docs-pdf", modal());
      await readerOption("sample-proof-of-address.png").click();
      await page.locator(".submitted-documents-image-preview img").evaluate((image) => image.complete ? undefined : new Promise((resolve) => { image.onload = resolve; image.onerror = resolve; }));
      await shot(page, "docs-image", modal());
      await back().click();
      state.documentsFailure = true;
      await menu(page, "Dashboard"); await menu(page, "Submitted Documents");
      await page.locator(".submitted-documents-load-error").waitFor();
      await shot(page, "docs-retry", page.locator(".submitted-documents-load-error"), { include: page.locator(".submitted-documents-protected"), pad: 15 });
      state.documentsFailure = false;
      await page.getByRole("button", { name: "Retry", exact: true }).click();
      await choices().locator("button.submitted-documents-option").first().waitFor();
      state.documents = [];
      await menu(page, "Dashboard"); await menu(page, "Submitted Documents");
      await choices().getByText("No documents uploaded yet.", { exact: true }).waitFor();
      await shot(page, "docs-empty", page.locator(".submitted-documents-page"));
      state.documents = structuredClone(fx.reviewDocuments);
    }

    if (wanted("settings")) {
    await menu(page, "Settings");
    await sidebarShot(page, "settings-sidebar", "Settings");
    await shot(page, "settings-overview", page.locator(".settings-sections"));
    const settingsSection = (key) => page.locator(`.settings-accordion-item[data-section="${key}"]`);
    const expand = async (key) => { await settingsSection(key).locator(".settings-accordion-toggle").click(); await page.waitForTimeout(500); await settingsSection(key).scrollIntoViewIfNeeded(); };
    await expand("password"); await shot(page, "settings-password", settingsSection("password"));
    await expand("personal"); await shot(page, "settings-personal", settingsSection("personal"));
    await page.getByRole("button", { name: "Edit Personal Information", exact: true }).click();
    await shot(page, "settings-personal-edit", page.locator(".mk-card")); await page.keyboard.press("Escape");
    await expand("appearance"); await shot(page, "settings-appearance", settingsSection("appearance"));
    await page.getByRole("switch", { name: "Dark mode", exact: true }).click(); await page.waitForTimeout(600);
    await shot(page, "settings-dark", settingsSection("appearance"));
    await page.getByRole("switch", { name: "Dark mode", exact: true }).click(); await page.waitForTimeout(400);
    await expand("language"); await shot(page, "settings-language", settingsSection("language"));
    await page.locator(".settings-language-trigger").click();
    await shot(page, "settings-language-options", page.locator(".settings-language-options"), { include: settingsSection("language") });
    await page.keyboard.press("Escape");
    }

    if (wanted("guide")) {
    await menu(page, "User Guide");
    await sidebarShot(page, "guide-sidebar", "User Guide");
    await page.getByRole("combobox", { name: "Search for a topic" }).fill("upload documents");
    await shot(page, "guide-search", page.locator(".user-guide-panel"), { include: [page.locator(".user-guide-panel"), page.locator(".user-guide-suggestions")] });
    await page.locator(".user-guide-suggestions").getByRole("button", { name: /^How to upload your onboarding documents/ }).click();
    await page.locator(".user-guide-shot img").evaluate((image) => image.complete && image.naturalWidth ? undefined : new Promise((resolve, reject) => {
      image.addEventListener("load", resolve, { once: true }); image.addEventListener("error", reject, { once: true });
    }));
    await shot(page, "guide-topic", page.locator(".user-guide-viewer"));
    }
    if (wanted("help")) {
    await menu(page, "Help");
    await sidebarShot(page, "help-sidebar", "Help");
    await shot(page, "help-search", page.locator(".compliance-help-search-panel"), { include: page.locator(".compliance-help-controls"), pad: 10 });
    await shot(page, "help-section", page.locator(".compliance-help-section").first());
    await shot(page, "help-magnifier", page.locator(".compliance-help-magnifier"), { include: page.locator(".compliance-help-page"), pad: 0 });
    }
    if (state.errors.length || state.unexpected.length) throw new Error(JSON.stringify({ errors: state.errors, unexpected: state.unexpected }));
    console.log("Client screenshots complete; no runtime errors or unexpected API requests.");
  } finally { await browser.close(); }
}

module.exports = { open, menu, shot, sidebarItem, generate, BASE, VIEW };
if (require.main === module) generate().catch((error) => { console.error(error); process.exitCode = 1; });
