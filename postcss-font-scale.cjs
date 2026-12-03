// Makes dashboard font sizes adjustable (Settings → Appearance → Font size).
// Every font-size in src/app/dashboard/**/*.css becomes calc(<size> + var(--fs-…-offset, 0px));
// useDashboardTheme sets the offsets on <html>, so nothing changes outside the dashboard.
// Heading rules (h1–h6 or a class containing "title"/"heading") use --fs-heading-offset;
// all other text uses --fs-text-offset.
const path = require("node:path");

const DASHBOARD_DIR = `${path.sep}src${path.sep}app${path.sep}dashboard${path.sep}`;
const PLAIN_SIZE = /^-?\d*\.?\d+(px|rem)$/i;
const COMPUTED_SIZE = /\b(var|calc|clamp|min|max)\(/i;
const HEADING_COMPOUND = /^(h[1-6](?:$|[:.\[#])|.*(?:^|[.#\-_])(?:title|titles|heading)(?:$|[-_:.\[#]))/i;

function lastCompound(selector) {
  return selector.trim().split(/\s*[>+~]\s*|\s+/).pop() || "";
}

function isHeadingRule(rule) {
  return String(rule.selector || "").split(",").some((selector) => HEADING_COMPOUND.test(lastCompound(selector)));
}

function plugin() {
  return {
    postcssPlugin: "postcss-font-scale",
    Once(root) {
      const file = root.source?.input?.file || "";
      if (!file.includes(DASHBOARD_DIR)) return;

      root.walkDecls(/^font-size$/i, (decl) => {
        if (decl.parent?.type !== "rule" || decl.value.includes("--fs-")) return;
        const value = decl.value.trim();
        if (!PLAIN_SIZE.test(value) && !COMPUTED_SIZE.test(value)) return;
        const offset = isHeadingRule(decl.parent) ? "--fs-heading-offset" : "--fs-text-offset";
        decl.value = `calc(${value} + var(${offset}, 0px))`;
      });
    },
  };
}

plugin.postcss = true;
module.exports = plugin;
module.exports.isHeadingRule = isHeadingRule;
