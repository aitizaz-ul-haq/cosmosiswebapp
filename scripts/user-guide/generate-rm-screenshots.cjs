// Generates all Investment Manager guide screenshots from fictitious browser fixtures.
// Start an isolated preview and run, for example:
// NODE_PATH=/tmp/cosmosis-rm-check/node_modules ROLE=rm BASE=http://127.0.0.1:3116 GUIDE_JWT_SECRET=cosmosis-rm-guide-local-preview node scripts/user-guide/generate-rm-screenshots.cjs
// ONLY=clients,registry,scheduled selects sections; OUT overrides the image destination.
process.env.ROLE = "rm";
const { createHarness } = require("./rm-shot-helpers.cjs");
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const modules = [
  ["./rm-overview-shots.cjs", ["dashboard", "topbar", "onboarding", "reports", "teams", "attachments", "notifications"]],
  ["./rm-client-shots.cjs", ["clients", "registry", "scheduled"]],
  ["./rm-submission-shots.cjs", ["information", "documents"]],
  ["./rm-support-shots.cjs", ["settings", "guide", "help"]],
];
(async () => {
  const errors = [];
  for (const [file, sections] of modules) {
    if (only && !sections.some((section) => only.includes(section))) continue;
    const h = await createHarness(only);
    try { await require(file)(h); } finally { errors.push(...h.errors); await h.browser.close(); }
  }
  if (errors.length) throw new Error(`Browser exceptions: ${errors.join(" | ")}`);
  console.log("Screenshot generation completed without browser exceptions.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
