const { chromium } = require("playwright-core");
const fx = process.env.ROLE === "rm" ? require("./rm-fixtures.cjs") : require("./fixtures.cjs");
const { reportFixture, initialReports, reportClients } = require("./client-report-fixtures.cjs");
const { assessmentGuideTeams, assessmentFixture, initialTeamAssessments } = require("./team-assessment-fixtures.cjs");

// A plain grey page-like image used as the "uploaded document" in the Document Viewer screenshot.
const SAMPLE_PNG = require("node:fs").readFileSync(require("node:path").join(__dirname, "sample-document.png"));
const BASE = process.env.BASE || "http://localhost:3101";
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function open({ width = 1600, height = 900 } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  // Supports an isolated preview with middleware enabled; API requests below still use fixtures only.
  const guideUser = process.env.ROLE === "rm" ? fx.rmMe : fx.me;
  const guideToken = process.env.GUIDE_TOKEN || (process.env.GUIDE_JWT_SECRET
    ? require("jsonwebtoken").sign({ id: guideUser.id, username: guideUser.username, role: guideUser.role, companyId: guideUser.companyId }, process.env.GUIDE_JWT_SECRET, { expiresIn: "2h" })
    : null);
  if (guideToken) await context.addCookies([{ name: "token", value: guideToken, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const page = await context.newPage();
  if (!process.env.NOCLOCK) await page.clock.setFixedTime(fx.NOW);
  const state = { clients: fx.clients.map((c) => ({ ...c })), defaultKeys: { information: false, documents: false }, previewFailure: false, documentsFailure: false, teams: fx.teams, notificationReads: new Map(), notificationReadFailure: false, notificationLoadFailure: false, notificationEvents: [] };
  if (process.env.TEAM_ASSESSMENT_GUIDE && guideUser.role === "rm") state.teams = assessmentGuideTeams(state.teams, fx.managers, guideUser);
  state.assessments = initialTeamAssessments(state.teams, fx.NOW);
  state.assessmentRequests = new Map();
  state.complianceRemarkRequests = new Map();
  state.assessmentLoadFailure = false;
  state.assessmentSaveFailure = false;
  state.reports = initialReports(state.clients, fx.rmMe, fx.NOW);
  state.reportRequests = new Map();
  state.reportLoadFailure = false;
  state.reportSaveFailure = false;
  await page.route("**/guide-docs/**", (route) => route.request().url().endsWith(".txt")
    ? route.fulfill({ status: state.previewFailure ? 500 : 200, contentType: "text/plain", body: "Sample client onboarding notes.\n\nIdentity and address documents are ready for review. This is invented guide content." })
    : route.fulfill({ status: 200, contentType: "image/png", body: SAMPLE_PNG }));
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path === "/api/me") return json(route, { success: true, user: process.env.ROLE === "rm" ? fx.rmMe : fx.me });
    if (path === "/api/users") return method === "GET" ? json(route, url.searchParams.get("count") ? { count: fx.managers.length } : { users: fx.managers }) : json(route, { success: true, user: fx.managers[0] });
    if (path === "/api/teams") return method === "GET" ? json(route, { teams: state.teams }) : json(route, { team: fx.teams[0] });
    if (path === "/api/team-assessments") {
      if (method === "GET") {
        if (state.assessmentLoadFailure) return json(route, { error: "Unable to load assessments. Please try again." }, 503);
        return json(route, { assessments: state.assessments.filter((assessment) =>
          (!url.searchParams.has("teamId") || assessment.teamId === url.searchParams.get("teamId"))
          && (!url.searchParams.has("memberId") || assessment.memberId === url.searchParams.get("memberId"))
          && (guideUser.role === "supervisor" || assessment.leaderId === guideUser.id))
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)) });
      }
      if (state.assessmentSaveFailure) return json(route, { error: "Unable to save the assessment. Please try again." }, 503);
      const body = JSON.parse(route.request().postData() || "{}");
      if (method === "POST") {
        const team = state.teams.find((item) => item._id === body.teamId);
        const member = team?.members.find((item) => item._id === body.memberId);
        if (guideUser.role !== "rm" || team?.leaderUserId !== guideUser.id || !member) return json(route, { error: "Forbidden" }, 403);
        let assessment = state.assessmentRequests.get(body.requestId);
        if (!assessment) {
          assessment = assessmentFixture(team, member, guideUser, fx.NOW, `64d${String(state.assessments.length + 1).padStart(21, "0")}`,
            { rating: body.rating, remarks: body.remarks.trim(), complianceRemarks: [] });
          state.assessments.unshift(assessment);
          state.assessmentRequests.set(body.requestId, assessment);
        }
        return json(route, { assessment }, 201);
      }
      if (method === "PATCH") {
        if (guideUser.role !== "supervisor") return json(route, { error: "Forbidden" }, 403);
        const assessment = state.assessments.find((item) => item.id === url.searchParams.get("id"));
        if (!assessment) return json(route, { error: "Assessment not found." }, 404);
        const key = `${assessment.id}:${body.requestId}`;
        if (!state.complianceRemarkRequests.has(key)) {
          assessment.complianceRemarks.push({ officerName: guideUser.fullName, remarks: body.remarks.trim(), createdAt: fx.NOW.toISOString() });
          state.complianceRemarkRequests.set(key, true);
        }
        return json(route, { assessment });
      }
      return json(route, { error: "Forbidden" }, 403);
    }
    if (path === "/api/notifications") return state.notificationLoadFailure
      ? json(route, { error: "Unable to load notifications. Please try again." }, 503)
      : json(route, { clients: state.clients, notifications: state.notificationEvents, pendingPhaseReports: [], reads: [...state.notificationReads.values()], serverTime: fx.NOW.toISOString() });
    if (path === "/api/clients") {
      const status = url.searchParams.get("status");
      return json(route, { clients: status ? state.clients.filter((c) => c.status === status) : state.clients });
    }
    // Legacy guide captures retain their existing activity rows. The staff
    // notification table and opened header bell also load phase-report tasks.
    if (path === "/api/client-reports/onboarding" && method === "GET" && url.searchParams.get("tasks") === "1") {
      return json(route, { pendingPhaseReports: [], notifications: [], serverTime: fx.NOW.toISOString() });
    }
    if (path === "/api/client-reports") {
      if (method === "POST") {
        if (guideUser.role !== "rm") return json(route, { error: "Forbidden" }, 403);
        if (state.reportSaveFailure) return json(route, { error: "Unable to save the report. Please try again." }, 503);
        const body = JSON.parse(route.request().postData() || "{}");
        if (!reportClients(state.clients, state.reports, { includeCompleted: true }).some((client) => client.profileId === body.profileId)) return json(route, { error: "This client is unavailable." }, 404);
        let report = state.reportRequests.get(body.requestId);
        if (!report) {
          const client = state.clients.find((item) => item.profileId === body.profileId);
          if (!client) return json(route, { error: "This client is unavailable." }, 404);
          report = reportFixture(client, guideUser, fx.NOW, `64c${String(state.reports.length + 1).padStart(21, "0")}`, body.remarks.trim());
          state.reports.unshift(report);
          state.reportRequests.set(body.requestId, report);
        }
        return json(route, { report, serverTime: fx.NOW.toISOString() });
      }
      if (state.reportLoadFailure) return json(route, { error: "Unable to load client reports. Please try again." }, 503);
      const profileId = url.searchParams.get("profileId");
      const clients = reportClients(state.clients, state.reports, { includeCompleted: Boolean(profileId) }).map((client) => ({
        ...client,
        assignedToEmail: fx.managers.find((manager) => manager.id === client.assignedToUserId)?.email || "",
      }));
      if (!profileId) return json(route, { clients, serverTime: fx.NOW.toISOString() });
      const client = clients.find((item) => item.profileId === profileId);
      if (!client) return json(route, { error: "This client is unavailable." }, 404);
      const reports = state.reports.filter((report) => report.profileId === profileId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return json(route, {
        client, reports: url.searchParams.get("latest") === "true" ? reports.slice(0, 1) : reports,
        ...(guideUser.role === "rm" ? { complianceOfficerEmails: [fx.me.email] } : {}),
        serverTime: fx.NOW.toISOString(),
      });
    }
    if (path === "/api/companies") return process.env.ROLE === "rm" ? json(route, { error: "Forbidden" }, 403) : json(route, { company: fx.company, companies: [fx.company] });
    if (path === "/api/clients/scheduled") {
      const client = state.clients.find((item) => item.profileId === url.searchParams.get("id")) || state.clients.find((item) => item.status === "scheduled");
      return json(route, { success: true, ...client, password: "GuideOnly4827!" });
    }
    if (path === "/api/verify-password") return json(route, { success: true });
    if (path === "/api/me/passkeys") {
      if (method === "PATCH") { const body = JSON.parse(route.request().postData() || "{}"); state.defaultKeys[body.section] = false; return json(route, { success: true }); }
      return json(route, { success: true, sections: Object.fromEntries(Object.entries(state.defaultKeys).map(([section, isDefault]) => [section, { isDefault }])) });
    }
    if (path === "/api/me/passkeys/verify") {
      const body = JSON.parse(route.request().postData() || "{}");
      if (process.env.ROLE === "rm" && state.defaultKeys[body.section]) return json(route, { error: "Change your default pass key in Settings before opening this section", code: "PASS_KEY_DEFAULT" }, 409);
      if (process.env.ROLE === "rm" && body.passKey !== "4827") return json(route, { error: "Incorrect pass key" }, 401);
      return json(route, { success: true });
    }
    if (path === "/api/notification-reads") {
      if (method !== "PATCH") return state.notificationLoadFailure
        ? json(route, { error: "Unable to load notifications. Please try again." }, 503)
        : json(route, { reads: [...state.notificationReads.values()] });
      if (state.notificationReadFailure) return json(route, { error: "Unable to mark this notification as read. Please try again." }, 503);
      const body = JSON.parse(route.request().postData() || "{}");
      const key = body.eventId || `${body.profileId.toLowerCase()}:${body.eventType}:${new Date(body.eventDate).toISOString()}`;
      const read = state.notificationReads.get(key) || { key, readAt: fx.NOW.toISOString() };
      state.notificationReads.set(key, read);
      return json(route, { read });
    }
    if (path === "/api/client-documents") return state.documentsFailure ? json(route, { error: "Failed to load submitted documents" }, 503) : json(route, { clients: fx.documentClients });
    return json(route, { success: true });
  });
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".menu-options", { timeout: 120000 });
  return { browser, page, state, context };
}

async function menu(page, label) {
  const item = page.locator(".menu-options:not(.menu-group-header)", { hasText: new RegExp(`^\\s*${label}\\s*$`) }).first();
  // Items inside a collapsed sidebar dropdown are hidden. The dropdowns are an accordion (opening one closes
  // the rest), so try each group header in turn until the item shows.
  if (!(await item.isVisible())) {
    const headers = page.locator(".menu-group-header");
    const count = await headers.count();
    for (let i = 0; i < count && !(await item.isVisible()); i += 1) {
      await headers.nth(i).click();
      await page.waitForTimeout(400);
    }
  }
  await item.click();
  await page.waitForTimeout(2200);
}

module.exports = { open, menu, json, BASE };
