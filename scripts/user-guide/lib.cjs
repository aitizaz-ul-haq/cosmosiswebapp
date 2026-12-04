const { chromium } = require("playwright-core");
const fx = require("./fixtures.cjs");

// A plain grey page-like image used as the "uploaded document" in the Document Viewer screenshot.
const SAMPLE_PNG = require("node:fs").readFileSync(require("node:path").join(__dirname, "sample-document.png"));
const BASE = process.env.BASE || "http://localhost:3101";
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function open({ width = 1600, height = 900 } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  if (!process.env.NOCLOCK) await page.clock.setFixedTime(fx.NOW);
  const state = { clients: fx.clients.map((c) => ({ ...c })) };
  await page.route("**/guide-docs/**", (route) => route.fulfill({ status: 200, contentType: "image/png", body: SAMPLE_PNG }));
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path === "/api/me") return json(route, { success: true, user: process.env.ROLE === "rm" ? fx.rmMe : fx.me });
    if (path === "/api/users") return method === "GET" ? json(route, url.searchParams.get("count") ? { count: fx.managers.length } : { users: fx.managers }) : json(route, { success: true, user: fx.managers[0] });
    if (path === "/api/teams") return method === "GET" ? json(route, { teams: fx.teams }) : json(route, { team: fx.teams[0] });
    if (path === "/api/clients") {
      const status = url.searchParams.get("status");
      return json(route, { clients: status ? state.clients.filter((c) => c.status === status) : state.clients });
    }
    if (path === "/api/companies") return json(route, { company: fx.company, companies: [fx.company] });
    if (path === "/api/verify-password") return json(route, { success: true });
    if (path === "/api/me/passkeys/verify") return json(route, { success: true });
    if (path === "/api/notification-reads") {
      if (method !== "PATCH") return json(route, { reads: [] });
      const body = JSON.parse(route.request().postData() || "{}");
      return json(route, { read: { key: `${body.profileId.toLowerCase()}:${body.eventType}:${new Date(body.eventDate).toISOString()}` } });
    }
    if (path === "/api/client-documents") return json(route, { clients: fx.documentClients });
    return json(route, { success: true });
  });
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".menu-options", { timeout: 120000 });
  return { browser, page };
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
