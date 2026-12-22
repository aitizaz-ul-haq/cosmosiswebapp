// Browser regressions for the actual dashboard with invented, strictly intercepted APIs.
// Start an isolated app copy with the dummy JWT secret below, then run:
// NODE_PATH=/tmp/cosmosis-browser-tools/node_modules BASE=http://localhost:3101 node scripts/check-onboarding-verification-browser.cjs
// Never point this harness at the normal development server or a deployed service.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const jwt = require("jsonwebtoken");
const { completeProfile, ids } = require("./check-onboarding-persistence.cjs");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");

const BASE = process.env.BASE || "http://localhost:3101";
const origin = new URL(BASE);
assert(["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname), "Use an isolated localhost fixture server.");
assert(origin.port && origin.port !== "3000", "Use an isolated preview port, never the user's development server.");
const SECRET = process.env.BROWSER_FIXTURE_JWT_SECRET || "isolated-completion-fixture-secret-20261221";
const OUT = process.env.OUT || "/tmp/cosmosis-onboarding-completion/browser";
fs.mkdirSync(OUT, { recursive: true });
const clone = value => structuredClone(value);
const oid = number => number.toString(16).padStart(24, "0");
const WHEN = "2026-12-18T11:00:00.000Z";
const ORIGINAL_NAME = "Fixture Client Original";
const FINAL_REMARKS = "All six submitted phases, identity and address evidence have been reviewed. Onboarding is verified.";
const load = createServerModuleLoader({ overrides: {
  "@/lib/mongodb": { connectToDatabase: async () => { throw new Error("Fixture must not access MongoDB"); } },
  "@/lib/auth": { verifyToken: () => null },
  "@/models/ClientProfile": { default: {} }, "@/models/User": { default: {} },
  "@/lib/storage/documentProvider": {}, "./pdfDocument": {},
} });
const { serializeOnboarding, validateOnboardingInput, prepareOnboardingUpdate } = load("src/lib/onboarding/server.js");
const { serializeVerificationClient } = load("src/lib/onboarding/verification.js");
const { renderFilledOnboardingPdf } = load("src/lib/onboarding/filledPdf.js");
let checks = 0;
const evidence = [];
async function check(name, run) {
  await run(); checks += 1; evidence.push(name); console.log(`ok ${checks} - ${name}`);
}
async function eventually(test, message) {
  const end = Date.now() + 7000;
  while (Date.now() < end) { if (await test()) return; await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.fail(message);
}

function profileFixture() {
  const profile = completeProfile();
  profile.status = "awaiting_verification";
  profile.sharedWithUserIds = [ids.stranger];
  profile.onboardingForms.completedSnapshot.filledFormDocument = {
    id: oid(102), sizeBytes: 1024, sha256: "a".repeat(64), pageCount: 6,
  };
  profile.documents.uploads.forEach((document, index) => {
    document.originalName = index ? "Fixture address.txt" : "Fixture identity.txt";
    document.mimeType = "text/plain";
    const snapshot = profile.onboardingForms.completedSnapshot.documents[index];
    snapshot.name = document.originalName; snapshot.mimeType = document.mimeType;
  });
  return profile;
}
async function samplePdf() {
  const profile = profileFixture();
  return (await renderFilledOnboardingPdf({ profile, snapshot: profile.onboardingForms.completedSnapshot, person: { fullName: ORIGINAL_NAME } })).bytes;
}

function fixtureState(kind, theme) {
  const manager = { id: ids.manager, _id: ids.manager, role: "rm", companyId: ids.company,
    username: "fixture.manager", fullName: "Fixture Investment Manager", email: "manager@example.test", isActive: true };
  const person = { id: ids.client, _id: ids.client, role: "client", companyId: ids.company,
    username: "fixture.client", fullName: ORIGINAL_NAME, email: "client@example.test", isActive: true };
  const actor = kind === "client" ? clone(person) : kind === "officer"
    ? { ...manager, id: ids.officer, _id: ids.officer, role: "supervisor", username: "fixture.officer", fullName: "Fixture Compliance Officer" }
    : kind === "shared" ? { ...manager, id: ids.stranger, _id: ids.stranger, username: "fixture.shared", fullName: "Fixture Shared Manager" } : clone(manager);
  actor.companyName = "Invented Onboarding Company";
  actor.preferences = { language: "en", theme, headingSize: "default", textSize: "default" };
  const state = { actor, manager, person, profile: profileFixture(), finalReport: null,
    failList: false, failDetails: false, saveFailures: 0, pdfFailures: 0, posts: [], patches: [], pdfs: new Map(), pdfReads: [],
    requests: [], unexpected: [], errors: [], mailto: [] };
  state.dto = () => {
    const profile = clone(state.profile);
    const people = new Map([[ids.client, { ...person, _id: ids.client }], [ids.manager, { ...manager, _id: ids.manager }]]);
    return serializeVerificationClient(profile, actor, people);
  };
  state.details = () => serializeOnboarding(clone(state.profile), { person, assignedRm: manager, client: kind === "client" });
  state.complete = body => {
    const dto = state.dto();
    const report = { reportId: oid(999), requestId: body.requestId, authorId: ids.manager, authorName: manager.fullName,
      clientName: person.fullName, remarks: body.remarks, revision: body.revision,
      submittedAt: dto.submittedAt, completedAt: WHEN, phases: dto.phases, documents: dto.documents };
    state.profile.onboardingVerification = report;
    state.profile.status = "completed";
    state.profile.onboarding.status = "approved"; state.profile.onboarding.approvedAt = WHEN;
    state.finalReport = state.dto().finalReport;
    return { success: true, client: state.dto(), report: state.finalReport, serverTime: WHEN };
  };
  // Use the application's real validation and PDF renderer. Nothing mutates until
  // the entire replacement form/PDF is prepared, matching the production CAS.
  state.amend = async body => {
    const prepared = prepareOnboardingUpdate(clone(state.profile), validateOnboardingInput(body), "2026-12-21T10:00:00.000Z");
    if (prepared.unchanged) return state.details();
    assert(prepared.amendment, "Browser amendment fixtures must exercise submitted forms");
    if (state.pdfFailures-- > 0) throw Object.assign(new Error("Fixture PDF generation unavailable. Please try again."), { status: 503 });
    const rendered = await renderFilledOnboardingPdf({ profile: state.profile, snapshot: prepared.record.completedSnapshot, person: state.person });
    const pdfId = oid(200 + prepared.record.revision);
    prepared.record.completedSnapshot.filledFormDocument = { id: pdfId, name: "Filled Onboarding Form.pdf", kind: "filled_onboarding_form",
      sizeBytes: rendered.bytes.length, sha256: createHash("sha256").update(rendered.bytes).digest("hex"), pageCount: rendered.pageCount, rendererVersion: 2 };
    const next = clone(state.profile);
    if (next.onboardingVerification?.reportId) (next.onboardingVerificationHistory ||= []).push(clone(next.onboardingVerification));
    next.onboardingForms = prepared.record;
    next.onboarding = { ...next.onboarding, ...prepared.onboarding, approvedAt: null };
    next.onboardingVerification = null;next.status = "awaiting_verification";
    state.pdfs.set(pdfId, rendered.bytes);state.profile = next;state.finalReport = null;
    return state.details();
  };
  return state;
}

async function harness(browser, pdf, kind = "manager", { theme = "light", mobile = false } = {}) {
  const state = fixtureState(kind, theme);
  state.pdfs.set(oid(102), pdf);
  Object.assign(state.profile.onboardingForms.completedSnapshot.filledFormDocument, { sizeBytes: pdf.length, sha256: createHash("sha256").update(pdf).digest("hex") });
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  await context.addCookies([{ name: "token", value: jwt.sign({ id: state.actor.id, companyId: ids.company, role: state.actor.role, username: state.actor.username }, SECRET, { expiresIn: "2h" }), url: BASE, httpOnly: true, sameSite: "Lax" }]);
  await context.addInitScript(() => window.addEventListener("unhandledrejection", event => { (window.__fixtureUnhandled ||= []).push(String(event.reason)); }));
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await context.route("**/api/**", async route => {
    const request = route.request(), url = new URL(request.url()), pathname = url.pathname, method = request.method();
    state.requests.push(`${method} ${pathname}`);
    if (method === "GET" && pathname === "/api/me") return json(route, { success: true, user: state.actor });
    if (method === "GET" && pathname === "/api/teams") return json(route, { teams: [] });
    if (method === "POST" && ["/api/log", "/api/log/batch"].includes(pathname)) return json(route, { success: true });
    if (method === "GET" && pathname === "/api/onboarding-verification") {
      if (state.failList && !url.searchParams.has("profileId")) return json(route, { error: "Fixture queue unavailable. Please try again." }, 503);
      if (state.failDetails && url.searchParams.has("profileId")) return json(route, { error: "Fixture review unavailable. Please try again." }, 503);
      return json(route, { success: true, ...(url.searchParams.has("profileId") ? { client: state.dto() } : { clients: [state.dto()] }), serverTime: WHEN });
    }
    if (method === "POST" && pathname === "/api/onboarding-verification") {
      const body = request.postDataJSON(); state.posts.push(body);
      if (kind !== "manager") { state.unexpected.push("Unauthorized completion request"); return json(route, { error: "Forbidden" }, 403); }
      if (state.saveFailures-- > 0) return json(route, { error: "Fixture save unavailable. Please try again." }, 503);
      return json(route, state.complete(body), 201);
    }
    if (method === "GET" && pathname === "/api/client-onboarding") return json(route, state.details());
    if (method === "PATCH" && pathname === "/api/client-onboarding") {
      if (kind !== "client") { state.unexpected.push("Unauthorized form amendment request");return json(route, { error: "Forbidden" }, 403); }
      const body = request.postDataJSON();state.patches.push(body);
      try { return json(route, await state.amend(body)); }
      catch (error) { return json(route, { error: error.message, code: error.code, ...error.details }, error.status || 422); }
    }
    if (["GET", "HEAD"].includes(method) && pathname === "/api/client-onboarding/pdf") {
      const reportId = url.searchParams.get("reportId");
      const report = reportId ? [state.profile.onboardingVerification, ...(state.profile.onboardingVerificationHistory || [])].find(entry => String(entry?.reportId) === reportId) : null;
      const pdfId = reportId ? report?.documents.find(document => document.kind === "filled_onboarding_form")?.id : state.profile.onboardingForms.completedSnapshot.filledFormDocument.id;
      const bytes = state.pdfs.get(String(pdfId));
      if (!bytes) { state.unexpected.push(`Unbound fixture PDF ${reportId || pdfId}`);return json(route, { error: "PDF unavailable" }, 404); }
      state.pdfReads.push({ method, reportId, pdfId: String(pdfId), sha256: createHash("sha256").update(bytes).digest("hex") });
      return route.fulfill({ status: 200, contentType: "application/pdf", headers: { "Cache-Control": "private, no-store", "Content-Length": String(bytes.length) }, body: method === "HEAD" ? "" : bytes });
    }
    if (method === "GET" && /^\/api\/client-documents\/file\/[a-f\d]{24}$/.test(pathname)) return route.fulfill({ status: 200, contentType: "text/plain", body: "Invented supporting document contents for verification review." });
    if (method === "GET" && pathname === "/api/clients/me") return json(route, { ...state.details(), profile: { ...state.profile, onboardingForms: undefined } });
    if (method === "GET" && pathname === "/api/client-documents/mine") {
      const documents = state.details().uploads;
      return json(route, { success: true, documents, documentCount: documents.length, knownSizeBytes: 1044, totalSizeBytes: 1044, unknownSizeCount: 0, canUpload: false });
    }
    state.unexpected.push(`${method} ${pathname}`);
    return json(route, { error: `Unexpected fixture API: ${method} ${pathname}` }, 501);
  });
  const page = await context.newPage();
  page.on("pageerror", error => state.errors.push(error.message));
  const session = await context.newCDPSession(page);
  await session.send("Page.enable");
  session.on("Page.frameRequestedNavigation", event => { if (event.url?.startsWith("mailto:")) state.mailto.push(event.url); });
  const go = async menu => {
    await page.goto(`${BASE}/dashboard?menu=${menu}`, { waitUntil: "domcontentloaded" });
    await page.locator(".menu-options").first().waitFor({ state: "attached" });
    await page.waitForFunction(() => !document.querySelector(".dashboard-page-loading:not([hidden])") || !document.querySelector(".dashboard-page-loading:not([hidden])")?.getClientRects().length);
  };
  const assertClean = async () => {
    assert.deepEqual(state.unexpected, [], "Every API request must match an explicit fixture");
    assert.deepEqual(state.errors, [], "No browser runtime errors");
    assert.deepEqual(await page.evaluate(() => window.__fixtureUnhandled || []), [], "No unhandled promise rejections");
  };
  return { context, page, state, go, assertClean };
}
const modal = page => page.locator(".verification-report-overlay .mk-card");
const phaseModal = page => page.locator(".mk-submission-overlay .mk-card");
const docModal = page => page.locator(".submitted-documents-viewer-overlay .mk-card");
const row = page => page.locator(".verification-table tbody tr").first();
const footer = (page, name) => modal(page).locator(".mk-footer").getByRole("button", { name, exact: true });
async function openMode(page, mode) {
  await row(page).locator(`[data-verification-mode="${mode}"]`).click();
  await modal(page).locator(".verification-phase-list .sub-phase").nth(5).waitFor();
}
async function noHorizontalOverflow(card) {
  const dimensions = await card.evaluate(element => ({ x: element.getBoundingClientRect().x, right: element.getBoundingClientRect().right, width: innerWidth,
    bodyScroll: element.querySelector(".mk-body").scrollWidth, bodyWidth: element.querySelector(".mk-body").clientWidth }));
  assert(dimensions.x >= -1 && dimensions.right <= dimensions.width + 1, "Dialog must fit the viewport");
  assert(dimensions.bodyScroll <= dimensions.bodyWidth + 1, "Dialog body must wrap without horizontal overflow");
}

async function managerChecks(browser, pdf) {
  const h = await harness(browser, pdf); const { page, state, go } = h;
  try {
    await check("Investment Manager queue lists awaiting verification with Verify and Complete", async () => {
      await go("verification"); await row(page).getByRole("button", { name: "Verify", exact: true }).waitFor();
      assert((await row(page).innerText()).includes(ORIGINAL_NAME));
      assert(await row(page).getByRole("button", { name: "Complete", exact: true }).isEnabled());
      assert.equal(await page.getByRole("combobox", { name: "Filter verification by status" }).inputValue(), "awaiting_verification");
    });
    await check("Verify reuses all six completed phase rows and lists supporting files plus filled PDF", async () => {
      await openMode(page, "review");
      assert.equal(await modal(page).locator(".verification-phase-list .sub-phase").count(), 6);
      assert.equal(await modal(page).locator(".verification-document").count(), 3);
      assert((await modal(page).innerText()).includes("Filled Onboarding Form.pdf"));
      assert.equal(await modal(page).locator("textarea").count(), 0);
    });
    await check("Each phase opens saved answers in its standard viewer and Escape returns to verification", async () => {
      for (let index = 0; index < 6; index += 1) {
        await modal(page).locator(".verification-phase-list .sub-phase").nth(index).getByRole("button", { name: "View", exact: true }).click();
        await phaseModal(page).waitFor();
        assert((await phaseModal(page).innerText()).includes(ORIGINAL_NAME));
        assert(await phaseModal(page).locator('input[type="search"]').isVisible());
        assert.equal(await phaseModal(page).getByRole("button", { name: "Edit", exact: true }).count(), 0);
        await page.keyboard.press("Escape"); await modal(page).waitFor();
      }
    });
    await check("Supporting document preview shows protected contents and returns to the verification modal", async () => {
      await modal(page).locator(".verification-document").first().getByRole("button", { name: "View Doc", exact: true }).click();
      await docModal(page).locator("pre").waitFor();
      assert((await docModal(page).innerText()).includes("Invented supporting document contents"));
      await docModal(page).getByRole("button", { name: "Back to Documents", exact: true }).click(); await modal(page).waitFor();
    });
    await check("Filled form performs private HEAD and embeds the PDF with a protected open link", async () => {
      await modal(page).locator(".verification-document").last().getByRole("button", { name: "View Doc", exact: true }).click();
      await docModal(page).locator("iframe").waitFor();
      assert.equal(await docModal(page).locator("iframe").getAttribute("src"), `/api/client-onboarding/pdf?profileId=${ids.profile}#view=Fit&navpanes=0`);
      assert.equal(await docModal(page).getByRole("link", { name: "Open Document in New Tab" }).getAttribute("href"), `/api/client-onboarding/pdf?profileId=${ids.profile}`);
      assert(state.requests.includes("HEAD /api/client-onboarding/pdf"));
      await page.keyboard.press("Escape"); await modal(page).waitFor();
    });
    await check("Verification keyboard focus stays in the dialog and closing restores the row trigger", async () => {
      await page.keyboard.press("Shift+Tab");
      assert(await modal(page).evaluate(element => element.contains(document.activeElement)));
      await page.keyboard.press("Escape"); await modal(page).waitFor({ state: "detached" });
      await eventually(() => row(page).locator('[data-verification-mode="review"]').evaluate(element => element === document.activeElement), "Focus should return to Verify");
      assert.equal(await page.locator("main.site-main").evaluate(element => element.inert), false);
    });
    await check("Complete opens the report interface and requires nonblank final remarks", async () => {
      await openMode(page, "complete");
      const remarks = page.locator("#verification-final-remarks");
      await eventually(() => remarks.evaluate(element => element === document.activeElement), "Remarks should receive focus");
      assert(await footer(page, "Complete verification").isDisabled());
      await remarks.fill("   "); assert(await footer(page, "Complete verification").isDisabled());
      assert.equal(await modal(page).locator(".verification-phase-list .sub-phase").count(), 6);
      await remarks.fill(FINAL_REMARKS);
    });
    await check("Failed completion retains remarks and Retry preserves the identical request UUID and revision", async () => {
      state.saveFailures = 1;
      await footer(page, "Complete verification").click(); await modal(page).getByRole("alert").waitFor();
      assert.equal(await page.locator("#verification-final-remarks").inputValue(), FINAL_REMARKS);
      assert.equal(state.posts.length, 1);
      await footer(page, "Retry").click(); await modal(page).locator(".client-report-saved").waitFor();
      assert.equal(state.posts.length, 2); assert.deepEqual(state.posts[0], state.posts[1]);
      assert.match(state.posts[0].requestId, /^[a-f\d-]{36}$/i);
      assert.equal(state.posts[0].revision, state.profile.onboardingForms.revision);
    });
    await check("Successful completion displays the immutable final report with phases, documents and remarks", async () => {
      assert.equal(state.profile.status, "completed");
      assert((await modal(page).locator(".mk-title").innerText()).includes("Final Onboarding Report"));
      assert.equal(await modal(page).locator("textarea").count(), 0);
      assert.equal(await modal(page).locator(".client-report-remarks").innerText(), FINAL_REMARKS);
      assert.equal(await modal(page).locator(".verification-phase-list .sub-phase").count(), 6);
      assert.equal(await modal(page).locator(".verification-document").count(), 3);
      await footer(page, "Close").click();
      assert.equal(await page.locator(".verification-table [data-verification-mode]").count(), 0);
    });
    await check("Completed filter retains saved report and no longer offers Complete", async () => {
      await page.getByRole("combobox", { name: "Filter verification by status" }).selectOption("completed");
      await row(page).locator('[data-verification-mode="report"]').waitFor();
      assert.equal(await row(page).locator('[data-verification-mode="complete"]').count(), 0);
      await openMode(page, "report"); assert.equal(await modal(page).locator(".client-report-remarks").innerText(), FINAL_REMARKS);
      await footer(page, "Close").click();
    });
    await check("Renamed current clients keep the original saved name throughout final report and nested viewers", async () => {
      state.person.fullName = "Fixture Client Renamed Later";
      await go("verification"); await page.getByRole("combobox", { name: "Filter verification by status" }).selectOption("completed");
      await row(page).locator('[data-verification-mode="report"]').waitFor();
      assert((await row(page).innerText()).includes("Fixture Client Renamed Later"));
      await openMode(page, "report");
      assert.equal(await modal(page).locator(".mk-subtitle").innerText(), ORIGINAL_NAME);
      assert((await modal(page).locator(".mk-section").first().innerText()).includes(ORIGINAL_NAME));
      await modal(page).locator(".sub-phase").first().getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(page).waitFor(); assert((await phaseModal(page).innerText()).includes(ORIGINAL_NAME));
      await page.keyboard.press("Escape");
      await modal(page).locator(".verification-document").first().getByRole("button", { name: "View Doc", exact: true }).click();
      await docModal(page).waitFor(); assert((await docModal(page).locator(".mk-subtitle").innerText()).includes(ORIGINAL_NAME));
      await page.keyboard.press("Escape"); await footer(page, "Close").click();
    });
    await check("Submitted amendments return completed clients to verification and retain the earlier immutable report", async () => {
      const original = clone(state.profile.onboardingVerification);
      await state.amend({ phase: 6, section: 0, revision: state.profile.onboardingForms.revision, answers: { "docs.notes": "A later version for the next verification review." } });
      assert.equal(state.profile.status, "awaiting_verification");assert.equal(state.profile.onboardingVerification, null);
      assert.deepEqual(state.profile.onboardingVerificationHistory[0], original);
      await go("verification");await row(page).locator('[data-verification-mode="review"]').waitFor();
      assert(await row(page).getByRole("button", { name: "Complete", exact: true }).isEnabled());
      await openMode(page, "review");
      const history = modal(page).locator(".verification-history details");
      assert.equal(await history.count(), 1);await history.locator("summary").click();
      assert((await history.innerText()).includes(ORIGINAL_NAME));
      assert((await history.innerText()).includes(FINAL_REMARKS));
      assert((await history.innerText()).includes(state.manager.fullName));
      assert.equal(await history.locator(".verification-history-phases li").count(), 6);
      assert.equal(await history.locator("textarea, .sub-phase button").count(), 0);
    });
    await check("Earlier final reports open their own protected original PDF instead of the current amended PDF", async () => {
      const original = state.profile.onboardingVerificationHistory[0];
      const history = modal(page).locator(".verification-history details");
      await history.locator(".verification-document").last().getByRole("button", { name: "View Doc", exact: true }).click();
      await docModal(page).locator("iframe").waitFor();
      const expected = `/api/client-onboarding/pdf?profileId=${ids.profile}&reportId=${original.reportId}`;
      assert.equal(await docModal(page).locator("iframe").getAttribute("src"), `${expected}#view=Fit&navpanes=0`);
      assert.equal(await docModal(page).getByRole("link", { name: "Open Document in New Tab" }).getAttribute("href"), expected);
      assert((await docModal(page).locator(".mk-subtitle").innerText()).includes(ORIGINAL_NAME));
      await eventually(() => state.pdfReads.some(read => read.reportId === String(original.reportId)), "Historical PDF must be read through its report binding");
      const read = state.pdfReads.find(read => read.reportId === String(original.reportId));
      assert.equal(read.pdfId, oid(102));assert.equal(read.sha256, createHash("sha256").update(pdf).digest("hex"));
      assert.notEqual(read.pdfId, state.profile.onboardingForms.completedSnapshot.filledFormDocument.id);
      await page.keyboard.press("Escape");await footer(page, "Close").click();
    });
    await check("Queue loading failure exposes Retry and recovers without a runtime exception", async () => {
      state.failList = true; await go("verification"); await page.locator(".verification-load-error").waitFor();
      state.failList = false; await page.locator(".verification-load-error").getByRole("button", { name: "Retry", exact: true }).click();
      await page.locator(".verification-load-error").waitFor({ state: "detached" });
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

async function roleChecks(browser, pdf) {
  const officer = await harness(browser, pdf, "officer");
  try {
    await check("Compliance Officer sees Verify and addressed Contact Investment Manager, without Complete", async () => {
      await officer.go("verification"); await row(officer.page).getByRole("button", { name: "Verify", exact: true }).waitFor();
      assert.equal(await row(officer.page).locator('[data-verification-mode="complete"]').count(), 0);
      const contact = row(officer.page).getByRole("button", { name: "Contact Investment Manager", exact: true });
      assert.equal(await contact.getAttribute("title"), "manager@example.test");
      await contact.click();
      await eventually(() => officer.state.mailto.length > 0, "Contact should request an addressed mailto navigation");
      assert.equal(new URL(officer.state.mailto[0]).pathname, "manager@example.test");
      assert.equal(new URL(officer.state.mailto[0]).searchParams.get("subject"), `Onboarding verification: ${ORIGINAL_NAME}`);
    });
    await check("Officer review opens phase/documents and exposes no remarks editing or completion action", async () => {
      await openMode(officer.page, "review");
      assert.equal(await modal(officer.page).locator("textarea").count(), 0);
      assert.equal(await modal(officer.page).getByRole("button", { name: "Complete verification", exact: true }).count(), 0);
      assert(await footer(officer.page, "Contact Investment Manager").isEnabled());
      await modal(officer.page).locator(".sub-phase").first().getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(officer.page).waitFor(); await officer.page.keyboard.press("Escape");
      await officer.page.keyboard.press("Escape"); assert.equal(officer.state.posts.length, 0);
    });
    await check("Missing assigned-manager email disables officer contact", async () => {
      officer.state.manager.email = ""; await officer.go("verification");
      assert(await row(officer.page).getByRole("button", { name: "Contact Investment Manager", exact: true }).isDisabled());
    });
    await officer.assertClean();
  } finally { await officer.context.close(); }
  const shared = await harness(browser, pdf, "shared");
  try {
    await check("Shared Investment Manager can review but cannot complete the assigned manager's onboarding", async () => {
      await shared.go("verification"); await row(shared.page).getByRole("button", { name: "Verify", exact: true }).waitFor();
      assert(await row(shared.page).getByRole("button", { name: "Complete", exact: true }).isDisabled());
      await openMode(shared.page, "review"); assert.equal(await modal(shared.page).locator(".sub-phase").count(), 6);
      await shared.page.keyboard.press("Escape"); assert.equal(shared.state.posts.length, 0);
    });
    await shared.assertClean();
  } finally { await shared.context.close(); }
}

async function mobileChecks(browser, pdf) {
  const h = await harness(browser, pdf, "manager", { theme: "dark", mobile: true });
  try {
    await check("Mobile dark verification keeps the report and all phase/document content inside the viewport", async () => {
      await h.go("verification"); await row(h.page).locator('[data-verification-mode="review"]').waitFor();
      assert.equal(await h.page.locator("html").getAttribute("data-dashboard-theme"), "dark");
      await openMode(h.page, "review"); await noHorizontalOverflow(modal(h.page));
      await h.page.screenshot({ path: path.join(OUT, "mobile-dark-verification.png"), fullPage: true });
      await modal(h.page).locator(".sub-phase").nth(2).getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(h.page).waitFor(); await noHorizontalOverflow(phaseModal(h.page)); await h.page.keyboard.press("Escape");
      await footer(h.page, "Close").click();
    });
    await check("Mobile Complete retains required remarks and visible form controls", async () => {
      await openMode(h.page, "complete");
      await h.page.locator("#verification-final-remarks").fill(FINAL_REMARKS);
      assert(await footer(h.page, "Complete verification").isEnabled()); await noHorizontalOverflow(modal(h.page));
      await footer(h.page, "Cancel").click(); assert.equal(h.state.posts.length, 0);
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

async function clientChecks(browser, pdf) {
  const h = await harness(browser, pdf, "client"); const { page, state, go } = h;
  const form = () => page.locator(".onb-modal");
  const notes = () => form().locator('textarea[name="docs.notes"]');
  const openNotes = async () => {
    await go("onboarding");
    await page.getByRole("button", { name: /Edit\s+Phase\s+6/ }).click();
    await notes().waitFor();
  };
  const currentBinding = () => clone(state.profile.onboardingForms.completedSnapshot.filledFormDocument);
  const savedNotes = () => state.details().forms["6"].answers["docs.notes"];
  const marker = "BROWSER_SAVED_PDF_NOTES_20261221";
  let beforeFailedSave, beforeBinding, beforeRevision;
  try {
    await check("Submitted client retains the awaiting verification notice and can open an editable onboarding phase", async () => {
      await go("onboarding");
      await page.getByText("Your onboarding has been submitted and is awaiting verification by your Investment Manager.", { exact: true }).waitFor();
      await page.getByRole("button", { name: /Edit\s+Phase\s+6/ }).click();await notes().waitFor();
      assert(await form().getByRole("button", { name: "Save Changes", exact: true }).isDisabled());
      assert.equal(await form().getByRole("button", { name: "Auto Fill", exact: true }).count(), 0);
      assert.equal(await form().locator('input[type="file"]:not([disabled])').count(), 0);
      await form().getByRole("button", { name: "Cancel", exact: true }).click();
    });
    await check("Submitted client retains six phase viewers and Edit returns to the matching saved form", async () => {
      await go("submissions"); await page.locator(".sub-list .sub-phase").nth(5).waitFor();
      assert.equal(await page.locator(".sub-list .sub-phase").count(), 6);
      await page.locator(".sub-list .sub-phase").nth(5).getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(page).waitFor();await phaseModal(page).getByRole("button", { name: "Edit", exact: true }).click();
      await notes().waitFor();assert.equal(await notes().inputValue(), savedNotes());
      await form().getByRole("button", { name: "Cancel", exact: true }).click();
    });
    await check("Submitted client lists own documents and opens the private filled onboarding PDF", async () => {
      await go("documents");
      await page.locator(".submitted-documents-option").filter({ hasText: "Filled Onboarding Form.pdf" }).waitFor();
      await page.locator(".submitted-documents-option").filter({ hasText: "Filled Onboarding Form.pdf" }).click();
      await docModal(page).locator("iframe").waitFor(); assert(state.requests.includes("HEAD /api/client-onboarding/pdf"));
      assert.equal(await docModal(page).getByRole("link", { name: "Open Document in New Tab" }).getAttribute("href"), `/api/client-onboarding/pdf?profileId=${ids.profile}`);
      await page.keyboard.press("Escape");
      assert.equal(state.requests.filter(request => /^(POST|PATCH|PUT|DELETE) \/api\/(client-onboarding|client-documents)/.test(request)).length, 0);
    });
    await check("Editing submitted Phase 6 Notes does not autosave and Cancel discards the unsaved draft", async () => {
      await openNotes();const original = savedNotes(), binding = currentBinding(), revision = state.profile.onboardingForms.revision;
      await notes().fill("This temporary unsaved note must be discarded.");
      await page.waitForTimeout(1000);assert.equal(state.patches.length, 0);
      assert.equal(savedNotes(), original);assert.deepEqual(currentBinding(), binding);
      await form().getByRole("button", { name: "Cancel", exact: true }).click();
      await form().waitFor({ state: "detached" });await openNotes();
      assert.equal(await notes().inputValue(), original);assert.equal(state.profile.onboardingForms.revision, revision);
      await form().getByRole("button", { name: "Cancel", exact: true }).click();
    });
    await check("PDF generation failure preserves the saved form, old PDF and editable dirty Notes draft", async () => {
      await openNotes();beforeFailedSave = clone(state.profile);beforeBinding = currentBinding();beforeRevision = state.profile.onboardingForms.revision;
      state.pdfFailures = 1;await notes().fill(marker);
      await form().getByRole("button", { name: "Save Changes", exact: true }).click();
      await form().getByRole("alert").waitFor();
      assert((await form().getByRole("alert").innerText()).includes("Fixture PDF generation unavailable"));
      assert.equal(await notes().inputValue(), marker);assert.deepEqual(state.profile, beforeFailedSave);
      assert.deepEqual(currentBinding(), beforeBinding);assert.equal(state.patches.length, 1);
      assert((await form().locator(".onb-form-save-status").innerText()).includes("Unsaved changes"));
    });
    await check("Retry atomically saves amended Notes and a new PDF revision, then closes the submitted form", async () => {
      await form().getByRole("button", { name: "Retry saving", exact: true }).click();
      await form().waitFor({ state: "detached" });
      assert.equal(state.patches.length, 2);assert.deepEqual(state.patches[0], state.patches[1]);
      assert.equal(state.profile.onboardingForms.revision, beforeRevision + 1);
      assert.equal(savedNotes(), marker);assert.equal(state.profile.status, "awaiting_verification");
      const binding = currentBinding();assert.notEqual(binding.id, beforeBinding.id);assert.notEqual(binding.sha256, beforeBinding.sha256);
      const generated = state.pdfs.get(binding.id);
      assert.equal(createHash("sha256").update(generated).digest("hex"), binding.sha256);
      const extracted = execFileSync("pdftotext", ["-", "-"], { input: generated, encoding: "utf8" });
      assert(extracted.replace(/\s/g, "").includes(marker), "Saved PDF must contain the newly committed Notes value, including wrapped text");
      await go("documents");await page.locator(".submitted-documents-option").filter({ hasText: "Filled Onboarding Form.pdf" }).click();
      await docModal(page).locator("iframe").waitFor();
      await eventually(() => state.pdfReads.some(read => read.pdfId === binding.id), "The current document viewer must read the newly bound PDF");
      await page.keyboard.press("Escape");
    });
    await check("Completed client amendments return to awaiting verification while retaining the original final report and PDF", async () => {
      state.complete({ requestId: "10000000-0000-4000-8000-000000000001", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      const originalReport = clone(state.profile.onboardingVerification), originalPdf = currentBinding();
      await go("onboarding"); await page.getByText("Your onboarding verification is complete.", { exact: true }).waitFor();
      await page.getByRole("button", { name: /Edit\s+Phase\s+6/ }).click();await notes().waitFor();
      await notes().fill("A completed client can submit a later verified version.");
      await form().getByRole("button", { name: "Save Changes", exact: true }).click();await form().waitFor({ state: "detached" });
      assert.equal(state.profile.status, "awaiting_verification");assert.equal(state.profile.onboardingVerification, null);
      assert.deepEqual(state.profile.onboardingVerificationHistory[0], originalReport);
      assert.notEqual(currentBinding().id, originalPdf.id);assert(state.pdfs.has(originalPdf.id));
      await page.getByText("Your onboarding has been submitted and is awaiting verification by your Investment Manager.", { exact: true }).waitFor();
    });
    await check("Amended client information stays viewable and submitted document uploads remain sealed", async () => {
      await go("submissions"); await page.locator(".sub-list .sub-phase").nth(5).waitFor();
      assert.equal(await page.locator(".sub-list .sub-phase").count(), 6);
      await page.locator(".sub-list .sub-phase").nth(5).getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(page).waitFor();assert((await phaseModal(page).innerText()).includes("A completed client can submit a later verified version."));
      await page.keyboard.press("Escape");await go("documents");
      await page.locator(".submitted-documents-option").filter({ hasText: "Filled Onboarding Form.pdf" }).waitFor();
      assert.equal(await page.locator('input[type="file"]:not([disabled])').count(), 0);
      assert.equal(state.requests.filter(request => /^(POST|PATCH|PUT|DELETE) \/api\/client-documents/.test(request)).length, 0);
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

async function mobileClientChecks(browser, pdf) {
  const h = await harness(browser, pdf, "client", { theme: "dark", mobile: true });
  try {
    await check("Mobile dark submitted form keeps Cancel, Previous, Next and Save Changes inside the original modal caps", async () => {
      await h.go("onboarding&phase=1&section=1");
      const form = h.page.locator(".onb-modal");
      await form.locator('input[name="holder1.nci.nci1"]').waitFor();
      assert.equal(await h.page.locator("html").getAttribute("data-dashboard-theme"), "dark");
      for (const name of ["Cancel", "Previous subsection", "Next subsection", "Save Changes"]) {
        assert(await form.getByRole("button", { name, exact: true }).isVisible(), `${name} must remain visible`);
      }
      await form.locator('input[name="holder1.nci.nci1"]').fill("MOBILE_CANCEL_ONLY");
      const dimensions = await form.evaluate(element => {
        const bounds = element.getBoundingClientRect();
        const regions = ["header", "body", "footer"].map(region => {
          const node = element.querySelector(`.onb-modal-${region}`), box = node.getBoundingClientRect();
          return { region, x: box.x, right: box.right, width: box.width, height: box.height, clientWidth: node.clientWidth, scrollWidth: node.scrollWidth };
        });
        const footer = element.querySelector(".onb-modal-footer").getBoundingClientRect();
        const buttons = [...element.querySelectorAll(".onb-modal-footer button")].map(button => {
          const box = button.getBoundingClientRect();return { name: button.getAttribute("aria-label") || button.textContent.trim(), x: box.x, right: box.right, y: box.y, bottom: box.bottom };
        });
        return { viewportWidth: innerWidth, viewportHeight: innerHeight, x: bounds.x, right: bounds.right, y: bounds.y, bottom: bounds.bottom, width: bounds.width, height: bounds.height, regions, buttons, footerTop: footer.y, footerBottom: footer.bottom };
      });
      assert(dimensions.width <= dimensions.viewportWidth * .8 + 1, "The original 80vw modal width cap must remain");
      assert(dimensions.height <= dimensions.viewportHeight * .9 + 1, "The original 90vh modal height cap must remain");
      assert(dimensions.x >= 0 && dimensions.right <= dimensions.viewportWidth && dimensions.y >= 0 && dimensions.bottom <= dimensions.viewportHeight);
      for (const region of dimensions.regions) assert(region.scrollWidth <= region.clientWidth + 1, `${region.region} must not overflow horizontally`);
      for (const button of dimensions.buttons) {
        assert(button.x >= dimensions.x && button.right <= dimensions.right, `${button.name} must stay within modal width`);
        assert(button.y >= dimensions.footerTop && button.bottom <= dimensions.footerBottom, `${button.name} must stay inside the footer`);
      }
      fs.writeFileSync(path.join(OUT, "mobile-client-amendment-layout.json"), JSON.stringify(dimensions, null, 2));
      await h.page.screenshot({ path: path.join(OUT, "mobile-client-amendment.png"), fullPage: true });
      await form.getByRole("button", { name: "Cancel", exact: true }).click();await form.waitFor({ state: "detached" });
      assert.equal(h.state.patches.length, 0, "Cancel must discard the mobile draft without a PATCH");
      console.log(`  mobile submitted modal: ${dimensions.width.toFixed(1)} × ${dimensions.height.toFixed(1)} in ${dimensions.viewportWidth} × ${dimensions.viewportHeight}; header/body/footer have no horizontal overflow`);
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

(async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    await managerChecks(browser, pdf); await roleChecks(browser, pdf); await mobileChecks(browser, pdf); await clientChecks(browser, pdf); await mobileClientChecks(browser, pdf);
    fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ groups: checks, checks: evidence, base: BASE, fixturesOnly: true }, null, 2));
    console.log(`Passed ${checks} onboarding verification browser groups; all APIs intercepted, no live data.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
