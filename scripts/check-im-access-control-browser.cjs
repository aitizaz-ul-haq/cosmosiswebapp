// Real Compliance UI with invented, strictly intercepted HTTP state only.
// NODE_PATH=/tmp/cosmosis-im-access-tools/node_modules BASE=http://localhost:3101 CAPTURE_GUIDE=1 node scripts/check-im-access-control-browser.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const jwt = require("jsonwebtoken");
const { chromium } = require("playwright-core");
const BASE = process.env.BASE || "http://localhost:3101";
const origin = new URL(BASE);
assert(["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) && origin.port && origin.port !== "3000", "Use an isolated localhost preview, never the user's development server.");
const OUT = process.env.IM_ACCESS_CONTROL_OUT || "/tmp/cosmosis-im-access-control-browser";
const root = path.resolve(__dirname, "..");
fs.mkdirSync(OUT, { recursive: true });
const checks = [], captures = [];
const defaults = () => ({ submittedInformation: true, submittedDocuments: true, downloadData: true, addClients: true });
const oid = (value) => value.toString(16).padStart(24, "0");
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const titles = ["Profile activation", "Submitted information access", "Submitted documents access", "Download submitted data", "Add clients"];
async function check(name, work) { await work(); checks.push(name); console.log(`ok ${checks.length} - ${name}`); }
async function capture(target, name) {
  const file = path.join(root, "public/images/user-guide", `${name}.webp`);
  const png = await target.screenshot({ animations: "disabled" });
  execFileSync("python3", ["-c", "import io,sys\nfrom PIL import Image\nim=Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')\nim.thumbnail((1400,1200),Image.Resampling.LANCZOS)\nim.save(sys.argv[1],'WEBP',quality=85)", file], { input: png });
  captures.push(path.relative(root, file));
}

async function fixture(browser, theme, mobile) {
  const actor = { id: oid(1), _id: oid(1), role: "supervisor", companyId: oid(2), companyName: "Invented Access Company",
    fullName: "Fixture Compliance Officer", username: "fixture.officer", email: "officer@example.test", isActive: true,
    preferences: { language: "en", theme, headingSize: "default", textSize: "default" } };
  const state = { users: Array.from({ length: 12 }, (_, index) => ({ _id: oid(100 + index), fullName: `Fixture Manager ${index + 1}`,
    username: `fixture.manager.${index + 1}`, email: `manager${index + 1}@example.test`, phone: `+44 7000 ${String(index + 1).padStart(6, "0")}`,
    isActive: index !== 1, ...(index ? { imPermissions: defaults() } : {}), revision: 0 })),
  patches: [], reads: [], unexpected: [], errors: [], failSave: false, conflict: false, failDetail: false, failList: false };
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1600, height: 1150 }, reducedMotion: "reduce" });
  await context.addCookies([{ name: "token", value: jwt.sign({ id: actor.id, role: actor.role, companyId: actor.companyId, username: actor.username },
    process.env.BROWSER_FIXTURE_JWT_SECRET || "isolated-completion-fixture-secret-20261221", { expiresIn: "2h" }), url: BASE, httpOnly: true, sameSite: "Lax" }]);
  await context.addInitScript(() => window.addEventListener("unhandledrejection", event => { (window.__fixtureUnhandled ||= []).push(String(event.reason)); }));
  await context.route("**/api/**", async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    if (method === "GET" && url.pathname === "/api/me") return json(route, { success: true, user: actor });
    if (method === "GET" && url.pathname === "/api/notifications") return json(route, { clients: [], notifications: [], pendingPhaseReports: [], reads: [] });
    if (method === "POST" && ["/api/log", "/api/log/batch"].includes(url.pathname)) return json(route, { success: true });
    if (url.pathname === "/api/users/im-access") {
      if (method === "GET") {
        const id = url.searchParams.get("id"); state.reads.push(id || "list");
        if (id ? state.failDetail : state.failList) return json(route, { error: "Fixture read unavailable" }, 503);
        return json(route, { success: true, ...(id ? { user: state.users.find(user => user._id === id) } : { users: state.users }) });
      }
      if (method === "PATCH") {
        const body = request.postDataJSON(); state.patches.push(body);
        if (state.failSave) return json(route, { error: "Fixture save unavailable" }, 503);
        const user = state.users.find(user => user._id === body.id);
        if (state.conflict) { state.conflict = false; user.revision += 1; user.imPermissions = { ...defaults(), submittedDocuments: false }; }
        if (user.revision !== body.revision) return json(route, { error: "Fixture concurrent change", code: "IM_ACCESS_CONFLICT" }, 409);
        Object.assign(user, { isActive: body.isActive, imPermissions: body.imPermissions, revision: user.revision + 1 });
        return json(route, { success: true, user });
      }
    }
    state.unexpected.push(`${method} ${url.pathname}`);
    return json(route, { error: "Unexpected fixture request" }, 501);
  });
  const page = await context.newPage();
  page.on("pageerror", error => state.errors.push(error.message));
  const go = async () => {
    await page.goto(`${BASE}/dashboard?menu=imaccess`, { waitUntil: "domcontentloaded" });
    await page.locator('.dashboard-content-stage[data-loading="false"]').waitFor();
    await page.locator(".im-access-page tbody tr").first().waitFor();
  };
  const assertClean = async () => {
    assert.deepEqual(state.unexpected, [], "All APIs must be intercepted explicitly");
    assert.deepEqual(state.errors, [], "No browser runtime errors");
    assert.deepEqual(await page.evaluate(() => window.__fixtureUnhandled || []), [], "No unhandled rejections");
  };
  return { context, page, state, go, assertClean };
}

async function run(browser, theme, mobile) {
  const h = await fixture(browser, theme, mobile), { page, state } = h;
  const prefix = `${theme}/${mobile ? "mobile" : "desktop"}`;
  const table = page.locator(".im-access-page"), modal = page.locator(".im-access-permissions-overlay .mk-card");
  const save = () => modal.getByRole("button", { name: "Save Changes", exact: true });
  const open = async (index = 0) => {
    await table.locator("tbody tr").nth(index).getByRole("button", { name: "Permissions", exact: true }).click();
    await modal.getByRole("switch", { name: titles[0], exact: true }).waitFor();
  };
  try {
    await h.go();
    await check(`${prefix}: IM Access Control is inside Compliance Management and lists active and inactive managers`, async () => {
      if (mobile) await page.getByRole("button", { name: "Open navigation", exact: true }).click();
      const group = page.locator("#dashboard-sidebar .menu-group").filter({ has: page.getByRole("button", { name: "Management", exact: true }) });
      assert.deepEqual(await group.locator(".menu-group-items .menu-options-label").allTextContents(), ["Investment Managers", "IM Access Control", "Teams"]);
      assert.equal(await group.getByRole("button", { name: "IM Access Control", exact: true }).getAttribute("aria-current"), "page");
      if (mobile) await page.locator("#dashboard-sidebar").getByRole("button", { name: "Close navigation", exact: true }).click();
      assert.equal(await table.locator("tbody tr").count(), 10);
      assert.equal(await table.getByText("Inactive", { exact: true }).count(), 1);
      assert.equal(await table.getByRole("button", { name: "Permissions", exact: true }).count(), 10);
    });
    await check(`${prefix}: all managers remain searchable with standard ten-row pagination`, async () => {
      await table.getByRole("button", { name: "Page 2", exact: true }).click();
      assert.equal(await table.locator("tbody tr").count(), 2);
      assert.equal(await table.locator("tbody tr").first().locator("td").first().textContent(), "Fixture Manager 11");
      await table.locator('input[type="search"]').fill("manager12@example.test");
      assert.equal(await table.locator("tbody tr").count(), 1);
      await table.locator('input[type="search"]').fill("");
      assert.equal(await table.locator("tbody tr").count(), 10);
    });
    await check(`${prefix}: Permissions reloads latest settings and defaults all five legacy switches to enabled`, async () => {
      const previousReads = state.reads.filter(id => id === state.users[0]._id).length;
      await open();
      assert(state.reads.filter(id => id === state.users[0]._id).length > previousReads, "Opening permissions must fetch current settings, including under React Strict Mode");
      assert.equal(await modal.getByRole("switch").count(), 5);
      for (const title of titles) assert.equal(await modal.getByRole("switch", { name: title, exact: true }).getAttribute("aria-checked"), "true");
      assert(await save().isDisabled());
      const dimensions = await modal.evaluate(element => ({ left: element.getBoundingClientRect().left, right: element.getBoundingClientRect().right, width: innerWidth,
        scroll: element.querySelector(".mk-body").scrollWidth, client: element.querySelector(".mk-body").clientWidth }));
      assert(dimensions.left >= -1 && dimensions.right <= dimensions.width + 1 && dimensions.scroll <= dimensions.client + 1);
      await page.keyboard.press("Shift+Tab");
      assert(await modal.evaluate(element => element.contains(document.activeElement)), "Focus must remain inside the dialog");
      if (!mobile && process.env.CAPTURE_GUIDE === "1") await capture(modal, "im-access-permissions");
    });
    await check(`${prefix}: Cancel discards changed switches without sending a write`, async () => {
      await modal.getByRole("switch", { name: titles[1], exact: true }).click();
      await modal.getByRole("button", { name: "Cancel", exact: true }).click();
      assert.equal(state.patches.length, 0);
      await open();
      assert.equal(await modal.getByRole("switch", { name: titles[1], exact: true }).getAttribute("aria-checked"), "true");
    });
    await check(`${prefix}: each switch saves a scoped boolean permission and updates activation only after confirmation`, async () => {
      for (const title of titles) await modal.getByRole("switch", { name: title, exact: true }).click();
      await save().click();
      await modal.waitFor({ state: "hidden" });
      assert.equal(state.patches.length, 1);
      assert.deepEqual(state.patches[0], { id: state.users[0]._id, revision: 0, isActive: false,
        imPermissions: { submittedInformation: false, submittedDocuments: false, downloadData: false, addClients: false } });
      assert.equal(await table.getByText("Inactive", { exact: true }).count(), 2);
      await page.getByRole("status").filter({ hasText: "IM access settings saved." }).waitFor();
      await open();
      for (const title of titles) assert.equal(await modal.getByRole("switch", { name: title, exact: true }).getAttribute("aria-checked"), "false");
    });
    await check(`${prefix}: failed saves retain the draft, expose an error and safely retry`, async () => {
      state.failSave = true;
      await modal.getByRole("switch", { name: titles[0], exact: true }).click();
      await save().click();
      await modal.getByRole("alert").waitFor();
      assert.equal(await modal.getByRole("switch", { name: titles[0], exact: true }).getAttribute("aria-checked"), "true");
      assert.equal(state.users[0].isActive, false);
      state.failSave = false;
      await save().click(); await modal.waitFor({ state: "hidden" });
      assert.equal(state.users[0].isActive, true);
    });
    await check(`${prefix}: concurrent changes block stale saves until latest settings are reloaded`, async () => {
      await open(); state.conflict = true;
      await modal.getByRole("switch", { name: titles[4], exact: true }).click();
      await save().click();
      await modal.getByRole("button", { name: "Reload settings", exact: true }).waitFor();
      assert(await save().isDisabled());
      await modal.getByRole("button", { name: "Reload settings", exact: true }).click();
      await modal.getByRole("switch", { name: titles[2], exact: true }).waitFor();
      assert.equal(await modal.getByRole("switch", { name: titles[2], exact: true }).getAttribute("aria-checked"), "false");
      assert.equal(await modal.getByRole("switch", { name: titles[4], exact: true }).getAttribute("aria-checked"), "true");
      await page.keyboard.press("Escape"); await modal.waitFor({ state: "hidden" });
    });
    await check(`${prefix}: failed permission reads show Retry without editable fabricated defaults`, async () => {
      state.failDetail = true;
      await table.locator("tbody tr").first().getByRole("button", { name: "Permissions", exact: true }).click();
      await modal.getByRole("alert").waitFor();
      assert.equal(await modal.getByRole("switch").count(), 0);
      assert(await save().isDisabled()); state.failDetail = false;
      await modal.getByRole("button", { name: "Retry", exact: true }).click();
      await modal.getByRole("switch", { name: titles[0], exact: true }).waitFor();
      await modal.getByRole("button", { name: "Cancel", exact: true }).click();
    });
    if (!mobile && process.env.CAPTURE_GUIDE === "1") await capture(page, "im-access-list");
    await page.screenshot({ path: path.join(OUT, `${prefix.replace("/", "-")}.png`), fullPage: true });
    await h.assertClean();
  } finally { await h.context.close(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try {
    await run(browser, "light", false); await run(browser, "dark", true);
    fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ groups: checks.length, checks, captures, fixturesOnly: true }, null, 2));
    console.log(`Passed ${checks.length} Compliance IM Access Control browser groups; captured ${captures.length} guide images.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
