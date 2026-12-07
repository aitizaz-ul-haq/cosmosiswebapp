// Shared real-browser capture helpers for Investment Manager guide screenshots.
const fs = require("node:fs");
const path = require("node:path");
const { open, menu } = require("./lib.cjs");

const OUT = process.env.OUT || path.join(__dirname, "../../public/images/user-guide/rm");
const sharp = require("sharp");
const VIEW = { width: 1800, height: 1100 };
const RING = "#ff7a1a";
fs.mkdirSync(OUT, { recursive: true });

const toBox = async (target) => (typeof target.boundingBox === "function" ? target.first().boundingBox() : target);
const union = (boxes) => {
  const x0 = Math.min(...boxes.map((b) => b.x)); const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.width)); const y1 = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

// Frames the screenshot around `include` (or the highlighted elements), padded and widened to a 16:10 close-up.
async function shot(page, name, { include, highlight = [], pad = 28, aspect = 1.6, exact = false }) {
  const highlightBoxes = [];
  for (const target of highlight) highlightBoxes.push(await toBox(target));
  const includeBoxes = [];
  for (const target of include || highlight) includeBoxes.push(await toBox(target));
  if ([...includeBoxes, ...highlightBoxes].some((box) => !box)) throw new Error(`Screenshot ${name}: target is not visible`);
  await page.evaluate(({ boxes, ring }) => {
    document.querySelectorAll(".__hl").forEach((node) => node.remove());
    for (const b of boxes) {
      const el = document.createElement("div");
      el.className = "__hl";
      el.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;left:${b.x - 5}px;top:${b.y - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;border:3px solid ${ring};border-radius:12px;box-shadow:0 0 0 5px ${ring}33`;
      document.body.appendChild(el);
    }
  }, { boxes: highlightBoxes, ring: RING });
  const viewport = page.viewportSize() || VIEW;
  const base = union([...includeBoxes, ...(exact ? [] : highlightBoxes).map((b) => ({ x: b.x - 8, y: b.y - 8, width: b.width + 16, height: b.height + 16 }))]);
  let w = base.width + pad * 2; let h = base.height + pad * 2;
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  if (w > viewport.width) { w = viewport.width; h = w / aspect; }
  if (h > viewport.height) { h = viewport.height; w = h * aspect; }
  let x = base.x + base.width / 2 - w / 2; let y = base.y + base.height / 2 - h / 2;
  x = Math.max(0, Math.min(x, viewport.width - w)); y = Math.max(0, Math.min(y, viewport.height - h));
  await page.waitForTimeout(250);
  const png = await page.screenshot({ clip: { x, y, width: w, height: h } });
  await sharp(png).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(OUT, `${name}.webp`));
  await page.evaluate(() => document.querySelectorAll(".__hl").forEach((node) => node.remove()));
  console.log("shot", name);
}

const sidebarItem = (page, label) => page.locator(".menu-options:not(.menu-group-header)", { hasText: new RegExp(`^\\s*${label}\\s*$`) }).first();
// Sidebar close-up: the full sidebar width, a few neighbouring items above and below. Opens collapsed dropdowns first.
async function sidebarShot(page, name, label) {
  const item = sidebarItem(page, label);
  if (!(await item.isVisible())) {
    const headers = page.locator(".menu-group-header");
    const count = await headers.count();
    for (let i = 0; i < count && !(await item.isVisible()); i += 1) {
      await headers.nth(i).click();
      await page.waitForTimeout(400);
    }
  }
  await page.waitForTimeout(500);
  const b = await item.boundingBox();
  await shot(page, name, { highlight: [item], include: [{ x: 0, y: Math.max(0, b.y - 100), width: 262, height: b.height + 200 }], pad: 0, aspect: 1.04 });
}
const modal = (page) => page.locator(".mk-card").last();
const footerButton = (page, name) => modal(page).locator(".mk-footer").getByRole("button", { name }).first();


async function createHarness(only = null) {
  const { browser, page, state, context } = await open(VIEW);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const closeModal = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(500); };
  const row = (text) => page.locator("tbody tr", { hasText: text }).first();
  const filterBar = () => [page.locator(".dashboard-page-view select:visible").first(), page.locator('.dashboard-page-view input[type="search"]:visible').first()];
  const searchInput = () => filterBar()[1];
  const rowAction = async (name, button, target) => shot(page, name, { highlight: [button], include: [target.locator("td").last(), page.locator("thead th").last()], pad: 120 });
  const shotPagination = async (name) => {
    const pagination = page.locator(".generic-table-pagination").first();
    await pagination.scrollIntoViewIfNeeded();
    await shot(page, name, { highlight: [pagination], include: [pagination], pad: 30, aspect: 3.4 });
  };
  const section = async (name, fn) => {
    if (only && !only.includes(name)) return;
    console.log("section", name);
    await fn();
    console.log("completed", name);
  };
  return { browser, page, state, context, errors, shot, sidebarShot, menu, modal, footerButton,
    closeModal, row, rowAction, filterBar, searchInput, shotPagination, section, VIEW };
}
module.exports = { createHarness };
