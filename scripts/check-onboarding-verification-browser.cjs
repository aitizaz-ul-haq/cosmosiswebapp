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
const IM_REMARKS = "Identity, address evidence and all submitted information have been checked by the Investment Manager.";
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
  profile.status = "im_verification";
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
    queueCount: 1, failList: false, failDetails: false, saveFailures: 0, pdfFailures: 0, posts: [], patches: [], pdfs: new Map(), pdfReads: [],
    requests: [], unexpected: [], errors: [], mailto: [] };
  state.dto = () => {
    const profile = clone(state.profile);
    const people = new Map([[ids.client, { ...person, _id: ids.client }], [ids.manager, { ...manager, _id: ids.manager }]]);
    return serializeVerificationClient(profile, actor, people);
  };
  state.details = () => serializeOnboarding(clone(state.profile), { person, assignedRm: manager, client: kind === "client" });
  state.verifyIm = body => {
    const dto = state.dto();
    state.profile.onboardingImVerification = { requestId: body.requestId, authorId: ids.manager, authorName: manager.fullName,
      remarks: body.remarks, revision: body.revision, submittedAt: dto.submittedAt, verifiedAt: WHEN };
    state.profile.status = "compliance_verification";
    return { success: true, client: state.dto(), report: null, serverTime: WHEN };
  };
  state.complete = body => {
    if (!state.profile.onboardingImVerification) state.verifyIm({ ...body, remarks: IM_REMARKS });
    const dto = state.dto();
    const report = { reportId: oid(999), requestId: body.requestId, authorId: ids.officer, authorName: "Fixture Compliance Officer",
      clientName: person.fullName, remarks: body.remarks, revision: body.revision,
      imVerification: clone(state.profile.onboardingImVerification),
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
    next.onboardingVerification = null;next.onboardingImVerification = null;next.status = "im_verification";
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
    if (method === "GET" && pathname === "/api/notifications") return json(route, { clients: [], notifications: [], pendingPhaseReports: [], reads: [] });
    if (method === "GET" && pathname === "/api/teams") return json(route, { teams: [] });
    if (method === "POST" && ["/api/log", "/api/log/batch"].includes(pathname)) return json(route, { success: true });
    if (method === "GET" && pathname === "/api/onboarding-verification") {
      if (state.failList && !url.searchParams.has("profileId")) return json(route, { error: "Fixture queue unavailable. Please try again." }, 503);
      if (state.failDetails && url.searchParams.has("profileId")) return json(route, { error: "Fixture review unavailable. Please try again." }, 503);
      const dto = state.dto();
      const status = url.searchParams.get("records") === "1" ? "completed" : kind === "officer" ? "compliance_verification" : "im_verification";
      const clients = dto.status === status ? Array.from({ length: state.queueCount }, (_, index) => index ? {
        ...dto, profileId: oid(1200 + index), fullName: `Fixture Client ${index + 1}`, username: `fixture.client.${index + 1}`,
      } : dto) : [];
      return json(route, { success: true, ...(url.searchParams.has("profileId") ? { client: dto } : { clients }), serverTime: WHEN });
    }
    if (method === "POST" && pathname === "/api/onboarding-verification") {
      const body = request.postDataJSON(); state.posts.push(body);
      if (!["manager", "officer"].includes(kind)) { state.unexpected.push("Unauthorized completion request"); return json(route, { error: "Forbidden" }, 403); }
      if (kind === "manager" && state.imRetryAfterCompliance) {
        if (state.posts.length === 1) {
          state.verifyIm(body);
          state.complete({ ...body, requestId: "10000000-0000-4000-8000-000000000005", remarks: FINAL_REMARKS });
          return json(route, { error: "Fixture response was lost after verification. Please try again." }, 503);
        }
        return json(route, { success: true, client: state.dto(), report: state.finalReport, serverTime: WHEN });
      }
      if (state.saveFailures-- > 0) return json(route, { error: "Fixture save unavailable. Please try again." }, 503);
      return json(route, kind === "manager" ? state.verifyIm(body) : state.complete(body), 201);
    }
    if (method === "GET" && pathname === "/api/client-onboarding") return json(route, state.details());
    if (method === "POST" && pathname === "/api/client-onboarding/activity") {
      (state.activityPosts ||= []).push(request.postDataJSON());
      return json(route, { success: true, recorded: true });
    }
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
      // The own-documents API includes an explicit safe preview type; onboarding
      // form upload descriptors omit it, so add it to the reused text fixtures.
      const documents = state.details().uploads.map(document => ({ ...document,
        previewType: document.mimeType === "text/plain" ? "text" : document.previewType,
      }));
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
    await page.locator('.dashboard-content-stage[data-loading="false"]').waitFor();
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
    await check("IM queue has one-line client identity, a single Verify action and no status dropdown", async () => {
      await go("verification"); await row(page).getByRole("button", { name: "Verify", exact: true }).waitFor();
      assert((await row(page).innerText()).includes(ORIGINAL_NAME));
      assert.equal(await row(page).getByRole("button").count(), 1);
      assert.equal(await row(page).locator("small").count(), 0);
      assert.equal(await page.getByRole("combobox", { name: "Filter verification by status" }).count(), 0);
      assert((await row(page).innerText()).includes("IM verification"));
    });
    await check("Verify opens all six saved phases and supporting files plus the filled PDF, with required IM remarks", async () => {
      await openMode(page, "review");
      assert.equal(await modal(page).locator(".verification-phase-list .sub-phase").count(), 6);
      assert.equal(await modal(page).locator(".verification-document").count(), 3);
      assert((await modal(page).innerText()).includes("Filled Onboarding Form.pdf"));
      assert.equal(await modal(page).locator("textarea").count(), 1);
      assert(await page.locator("#verification-im-remarks").isEnabled());
      assert(await footer(page, "Verify").isDisabled());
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
    await check("Supporting document preview returns to the verification modal without losing IM remarks", async () => {
      await page.locator("#verification-im-remarks").fill(IM_REMARKS);
      await modal(page).locator(".verification-document").first().getByRole("button", { name: "View Doc", exact: true }).click();
      await docModal(page).locator("pre").waitFor();
      assert((await docModal(page).innerText()).includes("Invented supporting document contents"));
      await docModal(page).getByRole("button", { name: "Back to Documents", exact: true }).click(); await modal(page).waitFor();
      assert.equal(await page.locator("#verification-im-remarks").inputValue(), IM_REMARKS);
    });
    await check("Filled form performs private HEAD and embeds the PDF with a protected open link", async () => {
      await modal(page).locator(".verification-document").last().getByRole("button", { name: "View Doc", exact: true }).click();
      await docModal(page).locator("iframe").waitFor();
      assert.equal(await docModal(page).locator("iframe").getAttribute("src"), `/api/client-onboarding/pdf?profileId=${ids.profile}#view=Fit&navpanes=0`);
      assert.equal(await docModal(page).getByRole("link", { name: "Open Document in New Tab" }).getAttribute("href"), `/api/client-onboarding/pdf?profileId=${ids.profile}`);
      assert(state.requests.includes("HEAD /api/client-onboarding/pdf"));
      await page.keyboard.press("Escape"); await modal(page).waitFor();
    });
    await check("Verification traps focus and closing restores Verify without saving the draft", async () => {
      await page.keyboard.press("Shift+Tab");
      assert(await modal(page).evaluate(element => element.contains(document.activeElement)));
      await page.keyboard.press("Escape"); await modal(page).waitFor({ state: "detached" });
      await eventually(() => row(page).locator('[data-verification-mode="review"]').evaluate(element => element === document.activeElement), "Focus should return to Verify");
      assert.equal(await page.locator("main.site-main").evaluate(element => element.inert), false);
      assert.equal(state.posts.length, 0);
    });
    await check("IM remarks must be nonblank and Verify/Close remain at the bottom right", async () => {
      await openMode(page, "review");
      const remarks = page.locator("#verification-im-remarks");
      await eventually(() => remarks.evaluate(element => element === document.activeElement), "Remarks should receive focus");
      assert(await footer(page, "Verify").isDisabled());
      await remarks.fill("   "); assert(await footer(page, "Verify").isDisabled());
      await remarks.fill(IM_REMARKS);
      assert.deepEqual(await modal(page).locator(".mk-footer button").allTextContents().then(items => items.map(item => item.trim())), ["Close", "Verify"]);
    });
    await check("Failed IM verification keeps remarks and retry uses the same UUID/revision", async () => {
      state.saveFailures = 1;
      await footer(page, "Verify").click(); await modal(page).getByRole("alert").waitFor();
      assert.equal(await page.locator("#verification-im-remarks").inputValue(), IM_REMARKS);
      assert.equal(state.posts.length, 1);
      await footer(page, "Retry").click(); await modal(page).waitFor({ state: "detached" });
      assert.equal(state.posts.length, 2); assert.deepEqual(state.posts[0], state.posts[1]);
      assert.match(state.posts[0].requestId, /^[a-f\d-]{36}$/i);
      assert.equal(state.posts[0].revision, state.profile.onboardingForms.revision);
    });
    await check("IM verification advances to compliance and removes the client from the IM queue", async () => {
      assert.equal(state.profile.status, "compliance_verification");
      assert.equal(state.profile.onboardingImVerification.remarks, IM_REMARKS);
      assert.equal(state.profile.onboardingVerification, undefined);
      assert.equal(await page.locator(".verification-table [data-verification-mode]").count(), 0);
      assert((await page.locator(".verification-notice").innerText()).includes("compliance verification"));
    });
    await check("Amended clients return to IM review while retaining both reviewers' earlier immutable remarks", async () => {
      state.complete({ requestId: "10000000-0000-4000-8000-000000000001", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      const original = clone(state.profile.onboardingVerification);
      state.person.fullName = "Fixture Client Renamed Later";
      await state.amend({ phase: 6, section: 0, revision: state.profile.onboardingForms.revision, answers: { "docs.notes": "A later version for the next verification review." } });
      assert.equal(state.profile.status, "im_verification");assert.equal(state.profile.onboardingVerification, null);
      assert.equal(state.profile.onboardingImVerification, null);
      assert.deepEqual(state.profile.onboardingVerificationHistory[0], original);
      await go("verification");await row(page).locator('[data-verification-mode="review"]').waitFor();
      await openMode(page, "review");
      const history = modal(page).locator(".verification-history details");
      assert.equal(await history.count(), 1);await history.locator("summary").click();
      assert((await history.innerText()).includes(ORIGINAL_NAME));
      assert((await history.innerText()).includes(IM_REMARKS));
      assert((await history.innerText()).includes(FINAL_REMARKS));
      assert((await history.innerText()).includes(state.manager.fullName));
      assert.equal(await history.locator(".verification-history-phases li").count(), 6);
      assert.equal(await history.locator("textarea, .sub-phase button").count(), 0);
    });
    await check("Earlier final reports open their original protected PDF and saved client name", async () => {
      const original = state.profile.onboardingVerificationHistory[0];
      const history = modal(page).locator(".verification-history details");
      await history.locator(".verification-document").last().getByRole("button", { name: "View Doc", exact: true }).click();
      await docModal(page).locator("iframe").waitFor();
      const expected = `/api/client-onboarding/pdf?profileId=${ids.profile}&reportId=${original.reportId}`;
      assert.equal(await docModal(page).locator("iframe").getAttribute("src"), `${expected}#view=Fit&navpanes=0`);
      assert.equal(await docModal(page).getByRole("link", { name: "Open Document in New Tab" }).getAttribute("href"), expected);
      assert((await docModal(page).locator(".mk-subtitle").innerText()).includes(ORIGINAL_NAME));
      await eventually(() => state.pdfReads.some(read => read.reportId === String(original.reportId)), "Historical PDF must use its report binding");
      const read = state.pdfReads.find(read => read.reportId === String(original.reportId));
      assert.equal(read.pdfId, oid(102));assert.equal(read.sha256, createHash("sha256").update(pdf).digest("hex"));
      assert.notEqual(read.pdfId, state.profile.onboardingForms.completedSnapshot.filledFormDocument.id);
      await page.keyboard.press("Escape");await footer(page, "Close").click();
    });
    await check("IM verification displays ten entries then page two begins at eleven and survives polling", async () => {
      state.queueCount = 12;await go("verification");await row(page).getByRole("button", { name: "Verify", exact: true }).waitFor();
      assert.equal(await page.locator(".verification-table tbody tr").count(), 10);
      assert((await page.locator(".verification-table .generic-table-pagination-info").innerText()).includes("1-10"));
      await page.getByRole("button", { name: "Page 2", exact: true }).click();
      assert.equal(await page.locator(".verification-table tbody tr").count(), 2);
      assert((await page.locator(".verification-table .generic-table-pagination-info").innerText()).includes("11-12"));
      await page.waitForTimeout(3300);
      assert((await page.locator(".verification-table .generic-table-pagination-info").innerText()).includes("11-12"));
      state.queueCount = 1;
    });
    await check("Queue loading failure exposes Retry and recovers without runtime exceptions", async () => {
      state.failList = true; await go("verification"); await page.locator(".verification-load-error").waitFor();
      state.failList = false; await page.locator(".verification-load-error").getByRole("button", { name: "Retry", exact: true }).click();
      await page.locator(".verification-load-error").waitFor({ state: "detached" });
    });
    await h.assertClean();
  } catch (error) {
    fs.writeFileSync(path.join(OUT, "staff-failure.json"), JSON.stringify({ url: page.url(), body: await page.locator("body").innerText(), errors: state.errors, requests: state.requests }, null, 2));
    await page.screenshot({ path: path.join(OUT, "staff-failure.png"), fullPage: true });
    throw error;
  } finally { await h.context.close(); }
}

async function roleChecks(browser, pdf) {
  const officer = await harness(browser, pdf, "officer");
  const { state, page, go } = officer;
  try {
    await check("Compliance queue is empty while the Investment Manager is still verifying", async () => {
      await go("verification");await page.getByText("No data found", { exact: true }).waitFor();
      assert.equal(await page.locator(".verification-table [data-verification-mode]").count(), 0);
      assert.equal(await page.getByRole("combobox", { name: "Filter verification by status" }).count(), 0);
    });
    await check("Only IM-verified clients enter compliance, with all action buttons on one line", async () => {
      state.verifyIm({ requestId: "10000000-0000-4000-8000-000000000002", remarks: IM_REMARKS, revision: state.profile.onboardingForms.revision });
      await go("verification"); await row(page).getByRole("button", { name: "Verify", exact: true }).waitFor();
      assert((await row(page).innerText()).includes("Compliance verification"));
      const tops = await row(page).locator(".management-row-action").evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().top));
      assert(tops.every(top => Math.abs(top - tops[0]) < 1));
      const contact = row(page).getByRole("button", { name: "Contact Investment Manager", exact: true });
      assert.equal(await contact.getAttribute("title"), "manager@example.test");
      await contact.click();
      await eventually(() => state.mailto.length > 0, "Contact should open an addressed mailto navigation");
      assert.equal(new URL(state.mailto[0]).pathname, "manager@example.test");
    });
    await check("Compliance modal has all phases/docs, saved IM remarks and required compliance remarks", async () => {
      await openMode(page, "review");
      assert.equal(await modal(page).locator(".verification-phase-list .sub-phase").count(), 6);
      assert.equal(await modal(page).locator(".verification-document").count(), 3);
      assert.equal(await modal(page).locator("textarea").count(), 1);
      assert.equal(await modal(page).locator(".client-report-remarks").innerText(), IM_REMARKS);
      assert(await page.locator("#verification-compliance-remarks").isEnabled());
      assert(await footer(page, "Verify").isDisabled());
      await modal(page).locator(".sub-phase").first().getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(page).waitFor();await page.keyboard.press("Escape");
      await page.locator("#verification-compliance-remarks").fill("   ");assert(await footer(page, "Verify").isDisabled());
      await page.locator("#verification-compliance-remarks").fill(FINAL_REMARKS);
      assert.deepEqual(await modal(page).locator(".mk-footer button").allTextContents().then(items => items.map(item => item.trim())), ["Close", "Verify"]);
    });
    await check("Compliance verification completes onboarding and retains both reviewers in the final report", async () => {
      await footer(page, "Verify").click();await modal(page).locator(".client-report-saved").waitFor();
      assert.equal(state.profile.status, "completed");assert.equal(state.profile.onboarding.status, "approved");
      assert.equal(await modal(page).locator("textarea").count(), 0);
      assert.equal(await modal(page).locator(".client-report-remarks").count(), 2);
      assert((await modal(page).innerText()).includes(IM_REMARKS));assert((await modal(page).innerText()).includes(FINAL_REMARKS));
      assert((await modal(page).innerText()).includes("Fixture Compliance Officer"));
      assert.equal(await modal(page).locator(".verification-document").count(), 3);
      await page.waitForTimeout(3300);
      assert(await modal(page).isVisible(), "The saved report must remain open after the role queue refresh removes the client");
      await footer(page, "Close").click();
      assert.equal(await page.locator(".verification-table [data-verification-mode]").count(), 0);
    });
    await officer.assertClean();
  } finally { await officer.context.close(); }
  const shared = await harness(browser, pdf, "shared");
  try {
    await check("Shared managers can inspect all submissions but cannot save IM verification remarks", async () => {
      await shared.go("verification");await openMode(shared.page, "review");
      assert.equal(await modal(shared.page).locator(".sub-phase").count(), 6);
      assert(await shared.page.locator("#verification-im-remarks").isDisabled());
      assert(await footer(shared.page, "Verify").isDisabled());
      await shared.page.keyboard.press("Escape");assert.equal(shared.state.posts.length, 0);
    });
    await shared.assertClean();
  } finally { await shared.context.close(); }
  const lateRetry = await harness(browser, pdf);
  try {
    await check("IM retry after a lost response still succeeds when compliance has already completed", async () => {
      lateRetry.state.imRetryAfterCompliance = true;
      await lateRetry.go("verification");await openMode(lateRetry.page, "review");
      await lateRetry.page.locator("#verification-im-remarks").fill(IM_REMARKS);
      await footer(lateRetry.page, "Verify").click();await modal(lateRetry.page).getByRole("alert").waitFor();
      assert.equal(lateRetry.state.profile.status, "completed");
      await footer(lateRetry.page, "Retry").click();await modal(lateRetry.page).waitFor({ state: "detached" });
      assert.equal(lateRetry.state.posts.length, 2);assert.deepEqual(lateRetry.state.posts[0], lateRetry.state.posts[1]);
      assert.equal(lateRetry.state.profile.onboardingImVerification.remarks, IM_REMARKS);
      assert.equal(lateRetry.state.profile.onboardingVerification.remarks, FINAL_REMARKS);
    });
    await lateRetry.assertClean();
  } finally { await lateRetry.context.close(); }

}

async function mobileChecks(browser, pdf) {
  for (const kind of ["manager", "officer"]) {
    const h = await harness(browser, pdf, kind, { theme: "dark", mobile: true });
    try {
      if (kind === "officer") h.state.verifyIm({ requestId: "10000000-0000-4000-8000-000000000003", remarks: IM_REMARKS, revision: h.state.profile.onboardingForms.revision });
      await check(`Mobile dark ${kind} verification keeps phases, docs, remarks and footer within viewport`, async () => {
        await h.go("verification");await openMode(h.page, "review");
        assert.equal(await h.page.locator("html").getAttribute("data-dashboard-theme"), "dark");
        await noHorizontalOverflow(modal(h.page));
        const remarks = h.page.locator(kind === "officer" ? "#verification-compliance-remarks" : "#verification-im-remarks");
        await remarks.fill(kind === "officer" ? FINAL_REMARKS : IM_REMARKS);
        assert(await footer(h.page, "Verify").isEnabled());
        assert(await footer(h.page, "Close").isVisible());
        await h.page.screenshot({ path: path.join(OUT, `mobile-dark-${kind}-verification.png`), fullPage: true });
        await modal(h.page).locator(".sub-phase").nth(2).getByRole("button", { name: "View", exact: true }).click();
        await phaseModal(h.page).waitFor();await noHorizontalOverflow(phaseModal(h.page));await h.page.keyboard.press("Escape");
        assert.equal(await remarks.inputValue(), kind === "officer" ? FINAL_REMARKS : IM_REMARKS);
        await footer(h.page, "Close").click();assert.equal(h.state.posts.length, 0);
      });
      await h.assertClean();
    } finally { await h.context.close(); }
  }
}

async function clientChecks(browser, pdf) {
  const h = await harness(browser, pdf, "client"); const { page, state, go } = h;
  const form = () => page.locator(".onb-modal");
  const notes = () => form().locator('textarea[name="docs.notes"]');
  const openNotes = async () => {
    await go("onboarding&phase=6&section=0");
    await notes().waitFor();
  };
  const currentBinding = () => clone(state.profile.onboardingForms.completedSnapshot.filledFormDocument);
  const savedNotes = () => state.details().forms["6"].answers["docs.notes"];
  const marker = "BROWSER_SAVED_PDF_NOTES_20261221";
  let beforeFailedSave, beforeBinding, beforeRevision, beforeCompletedPreview;
  try {
    await check("Submitted client sees centered IM verification, a green hourglass and a usable contact link above a blurred inert page", async () => {
      await go("onboarding");
      const panel = page.locator(".client-onboarding-status-panel");
      await panel.getByRole("heading", { name: "IM verification", exact: true }).waitFor();
      assert.equal(await panel.locator('[data-status-icon="hourglass"]').count(), 1);
      assert.equal(await page.locator(".client-onboarding-status-background").getAttribute("inert"), "");
      assert.equal(await page.locator(".client-onboarding-status-background").getAttribute("aria-hidden"), "true");
      assert.notEqual(await page.locator(".client-onboarding-status-background").evaluate(element => getComputedStyle(element).filter), "none");
      assert.equal(await panel.getByRole("link", { name: "Contact Investment Manager", exact: true }).getAttribute("href"), "mailto:manager@example.test?subject=Onboarding%20status%20enquiry");
      assert(await page.locator("#dashboard-sidebar").getByRole("button", { name: "Settings", exact: true }).isVisible());
      assert.equal(await page.locator("#dashboard-sidebar").evaluate(element => Boolean(element.closest('[inert], .client-onboarding-status'))), false);
      await page.screenshot({ path: path.join(OUT, "client-im-verification.png"), fullPage: true });
      await openNotes();
      assert(await form().getByRole("button", { name: "Save Changes", exact: true }).isDisabled());
      assert.equal(await form().getByRole("button", { name: "Auto Fill", exact: true }).count(), 0);
      assert.equal(await form().locator('input[type="file"]:not([disabled])').count(), 0);
      await form().getByRole("button", { name: "Cancel", exact: true }).click();
    });
    await check("Completed client retains six phase viewers and Edit returns to the matching saved form", async () => {
      beforeCompletedPreview = clone(state.profile);
      state.complete({ requestId: "10000000-0000-4000-8000-000000000006", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      await go("submissions"); await page.locator(".sub-list .sub-phase").nth(5).waitFor();
      assert.equal(await page.locator(".sub-list .sub-phase").count(), 6);
      await page.locator(".sub-list .sub-phase").nth(5).getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(page).waitFor();await phaseModal(page).getByRole("button", { name: "Edit", exact: true }).click();
      await notes().waitFor();assert.equal(await notes().inputValue(), savedNotes());
      await form().getByRole("button", { name: "Cancel", exact: true }).click();
    });
    await check("Completed client lists own documents and opens the private filled onboarding PDF", async () => {
      await go("documents");
      await page.locator(".submitted-documents-option").filter({ hasText: "Filled Onboarding Form.pdf" }).waitFor();
      await page.locator(".submitted-documents-option").filter({ hasText: "Filled Onboarding Form.pdf" }).click();
      await docModal(page).locator("iframe").waitFor(); assert(state.requests.includes("HEAD /api/client-onboarding/pdf"));
      assert.equal(await docModal(page).getByRole("link", { name: "Open Document in New Tab" }).getAttribute("href"), `/api/client-onboarding/pdf?profileId=${ids.profile}`);
      await page.keyboard.press("Escape");
      assert.equal(state.requests.filter(request => /^(POST|PATCH|PUT|DELETE) \/api\/(client-onboarding|client-documents)/.test(request)).length, 0);
      state.profile = beforeCompletedPreview;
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
      assert.equal(savedNotes(), marker);assert.equal(state.profile.status, "im_verification");
      const binding = currentBinding();assert.notEqual(binding.id, beforeBinding.id);assert.notEqual(binding.sha256, beforeBinding.sha256);
      const generated = state.pdfs.get(binding.id);
      assert.equal(createHash("sha256").update(generated).digest("hex"), binding.sha256);
      const extracted = execFileSync("pdftotext", ["-", "-"], { input: generated, encoding: "utf8" });
      assert(extracted.replace(/\s/g, "").includes(marker), "Saved PDF must contain the newly committed Notes value, including wrapped text");
      await go("documents");
      await page.locator(".client-onboarding-status-panel").getByRole("heading", { name: "IM verification", exact: true }).waitFor();
      assert.equal(await page.locator(".submitted-documents-option").count(), 0, "Amended documents wait for fresh verification");
      const awaitingReview = clone(state.profile);
      state.complete({ requestId: "10000000-0000-4000-8000-000000000007", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      await go("documents");await page.locator(".submitted-documents-option").filter({ hasText: "Filled Onboarding Form.pdf" }).click();
      await docModal(page).locator("iframe").waitFor();
      await eventually(() => state.pdfReads.some(read => read.pdfId === binding.id), "The current document viewer must read the newly bound PDF");
      await page.keyboard.press("Escape");
      state.profile = awaitingReview;
    });
    await check("Completed client amendments return to IM verification while retaining the original final report and PDF", async () => {
      state.complete({ requestId: "10000000-0000-4000-8000-000000000001", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      const originalReport = clone(state.profile.onboardingVerification), originalPdf = currentBinding();
      await go("onboarding"); await page.locator(".client-onboarding-status-panel").getByRole("heading", { name: "Onboarding complete", exact: true }).waitFor();
      await openNotes();
      await notes().fill("A completed client can submit a later verified version.");
      await form().getByRole("button", { name: "Save Changes", exact: true }).click();await form().waitFor({ state: "detached" });
      assert.equal(state.profile.status, "im_verification");assert.equal(state.profile.onboardingVerification, null);
      assert.deepEqual(state.profile.onboardingVerificationHistory[0], originalReport);
      assert.notEqual(currentBinding().id, originalPdf.id);assert(state.pdfs.has(originalPdf.id));
      await page.locator(".client-onboarding-status-panel").getByRole("heading", { name: "IM verification", exact: true }).waitFor();
    });
    await check("Amended clients wait for fresh verification before submitted data becomes viewable again", async () => {
      for (const menu of ["submissions", "documents"]) {
        await go(menu);
        await page.locator(".client-onboarding-status-panel").getByRole("heading", { name: "IM verification", exact: true }).waitFor();
        assert.equal(await page.locator(".sub-list, .submitted-documents-option").count(), 0);
      }
      state.complete({ requestId: "10000000-0000-4000-8000-000000000008", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      await go("submissions"); await page.locator(".sub-list .sub-phase").nth(5).waitFor();
      assert.equal(await page.locator(".sub-list .sub-phase").count(), 6);
      await page.locator(".sub-list .sub-phase").nth(5).getByRole("button", { name: "View", exact: true }).click();
      await phaseModal(page).waitFor();assert((await phaseModal(page).innerText()).includes("A completed client can submit a later verified version."));
      await page.keyboard.press("Escape");await go("documents");
      await page.locator(".submitted-documents-option").filter({ hasText: "Filled Onboarding Form.pdf" }).waitFor();
      assert.equal(await page.locator('input[type="file"]:not([disabled])').count(), 0);
      assert.equal(state.requests.filter(request => /^(POST|PATCH|PUT|DELETE) \/api\/client-documents/.test(request)).length, 0);
    });
    await check("Client status notices distinguish hold, cancellation, both verification stages and completion without blurring navigation", async () => {
      const original = clone(state.profile);
      for (const [status, heading, icon] of [
        ["on_hold", "Onboarding on hold", "warning"], ["cancelled", "Onboarding cancelled", "cross"],
        ["compliance_verification", "Compliance verification", "officer"], ["completed", "Onboarding complete", "check"],
        ["awaiting_verification", "IM verification", "hourglass"],
      ]) {
        state.profile = clone(original);
        if (status === "compliance_verification") state.verifyIm({ requestId: "10000000-0000-4000-8000-000000000002", revision: state.profile.onboardingForms.revision, remarks: IM_REMARKS });
        else if (status === "completed") state.complete({ requestId: "10000000-0000-4000-8000-000000000003", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
        else state.profile.status = status;
        const requestStart = state.requests.length;
        await go("onboarding");
        const panel = page.locator(".client-onboarding-status-panel");
        await panel.getByRole("heading", { name: heading, exact: true }).waitFor();
        assert.equal(await panel.locator(`[data-status-icon="${icon}"]`).count(), 1);
        assert.equal(await page.locator("#dashboard-sidebar").evaluate(element => getComputedStyle(element).filter), "none");
        assert.equal(await panel.getByRole("link", { name: "Contact Investment Manager", exact: true }).count(), 1);
        const layout = await panel.evaluate(element => {
          const box = element.getBoundingClientRect();
          return { x: box.x, right: box.right, top: box.top, bottom: box.bottom, width: innerWidth, height: innerHeight, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth };
        });
        assert(layout.x >= 0 && layout.right <= layout.width, `${status} panel must fit the viewport`);
        assert(layout.top >= 0 && layout.bottom <= layout.height, `${status} panel must be visible without scrolling`);
        assert(layout.scrollWidth <= layout.clientWidth + 1, `${status} panel must not overflow`);
        if (["on_hold", "cancelled"].includes(status)) {
          assert.equal(state.requests.slice(requestStart).filter(request => request === "GET /api/client-onboarding").length, 0, "Blocked status must not request private forms");
          await go("submissions"); assert.equal(await page.locator(".sub-list").count(), 0, "Blocked client cannot see submissions");
          await go("documents"); assert.equal(await page.locator(".submitted-documents-option").count(), 0, "Blocked client cannot see documents");
          await go("onboarding");await panel.waitFor();
        }
        await page.screenshot({ path: path.join(OUT, `client-status-${status}.png`), fullPage: true });
      }
      state.profile = original;
    });
    await check("Client verification notices advance through both staff reviews during live refresh", async () => {
      state.profile.status = "im_verification";state.profile.onboardingImVerification = null;
      await go("onboarding");
      const panel = page.locator(".client-onboarding-status-panel");
      await panel.getByRole("heading", { name: "IM verification", exact: true }).waitFor();
      state.verifyIm({ requestId: "10000000-0000-4000-8000-000000000004", revision: state.profile.onboardingForms.revision, remarks: IM_REMARKS });
      await panel.getByRole("heading", { name: "Compliance verification", exact: true }).waitFor();
      state.complete({ requestId: "10000000-0000-4000-8000-000000000005", revision: state.profile.onboardingForms.revision, remarks: FINAL_REMARKS });
      await panel.getByRole("heading", { name: "Onboarding complete", exact: true }).waitFor();
      assert.equal(await panel.locator('[data-status-icon="check"]').count(), 1);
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
    await check("Mobile dark status notices fit the screen, retain contact actions and leave the navigation drawer usable", async () => {
      const original = clone(h.state.profile);
      for (const [status, heading] of [["on_hold", "Onboarding on hold"], ["cancelled", "Onboarding cancelled"], ["im_verification", "IM verification"], ["compliance_verification", "Compliance verification"], ["completed", "Onboarding complete"]]) {
        h.state.profile = clone(original);h.state.profile.status = status;
        await h.go("onboarding");
        const panel = h.page.locator(".client-onboarding-status-panel");
        await panel.getByRole("heading", { name: heading, exact: true }).waitFor();
        const bounds = await panel.evaluate(element => { const box = element.getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: innerWidth, height: innerHeight, scroll: document.documentElement.scrollWidth }; });
        assert(bounds.left >= 0 && bounds.right <= bounds.width, `${status} must fit mobile width`);
        assert(bounds.top >= 0 && bounds.bottom <= bounds.height, `${status} must fit mobile height`);
        assert(bounds.scroll <= bounds.width + 1, `${status} must not cause horizontal page scrolling`);
        assert(await panel.getByRole("link", { name: "Contact Investment Manager", exact: true }).isVisible());
        await h.page.getByRole("button", { name: "Open navigation", exact: true }).click();
        assert(await h.page.locator("#dashboard-sidebar").getByRole("button", { name: "Settings", exact: true }).isVisible());
        await h.page.locator("#dashboard-sidebar").getByRole("button", { name: "Close navigation", exact: true }).click();
        await h.page.screenshot({ path: path.join(OUT, `mobile-dark-status-${status}.png`), fullPage: true });
      }
      h.state.profile = original;
    });
    await h.assertClean();
  } finally { await h.context.close(); }
}

module.exports = { harness, samplePdf, check, eventually, fixtureState, profileFixture, IM_REMARKS, FINAL_REMARKS, ORIGINAL_NAME, WHEN };

if (require.main === module) (async () => {
  const pdf = await samplePdf();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    if (process.env.BROWSER_SCOPE !== "client") { await managerChecks(browser, pdf);await roleChecks(browser, pdf);await mobileChecks(browser, pdf); }
    if (process.env.BROWSER_SCOPE !== "staff") { await clientChecks(browser, pdf);await mobileClientChecks(browser, pdf); }
    fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ groups: checks, checks: evidence, base: BASE, fixturesOnly: true }, null, 2));
    console.log(`Passed ${checks} onboarding verification browser groups; all APIs intercepted, no live data.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
