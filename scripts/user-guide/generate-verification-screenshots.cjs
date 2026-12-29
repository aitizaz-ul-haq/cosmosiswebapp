// Capture the current two-stage verification and Records guides using invented,
// intercepted records only. Requires an isolated localhost app (never port 3000).
// NODE_PATH=/tmp/cosmosis-browser-tools/node_modules BASE=http://localhost:3101 node scripts/user-guide/generate-verification-screenshots.cjs
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const { harness, samplePdf, IM_REMARKS, FINAL_REMARKS } = require("../check-onboarding-verification-browser.cjs");
const { attachReportFixture } = require("../check-onboarding-report-history-browser.cjs");

const root = path.resolve(__dirname, "../..");
const evidence = process.env.CAPTURE_EVIDENCE || "/tmp/cosmosis-verification-stages/guide-captures";
fs.mkdirSync(evidence, { recursive: true });
const captures = [];
async function capture(target, directory, name) {
  const png = await target.screenshot({ animations: "disabled" });
  const filename = path.join(directory, `${name}.webp`);
  // Packaging actual browser pixels as the WebP assets used by the guide.
  execFileSync("python3", ["-c", [
    "import io, sys",
    "from PIL import Image",
    "image = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')",
    "image.thumbnail((1400, 1200), Image.Resampling.LANCZOS)",
    "image.save(sys.argv[1], 'WEBP', quality=85)",
  ].join("\n"), filename], { input: png });
  captures.push(path.relative(root, filename));
  console.log(`Captured ${path.relative(root, filename)}`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const pdf = await samplePdf();
  try {
    for (const kind of ["manager", "officer"]) {
      const h = await harness(browser, pdf, kind);
      await attachReportFixture(h);
      try {
        const directory = path.join(root, "public/images/user-guide", kind === "manager" ? "rm" : "");
        fs.mkdirSync(directory, { recursive: true });
        await h.page.setViewportSize({ width: 1600, height: 1100 });
        const revision = h.state.profile.onboardingForms.revision;
        if (kind === "officer") h.state.verifyIm({ requestId: "10000000-0000-4000-8000-000000000010", revision, remarks: IM_REMARKS });
        await h.go("verification");
        await h.page.locator('.verification-table [data-verification-mode="review"]').first().waitFor();
        await capture(h.page.locator(".verification-table"), directory, "verification-queue");
        await h.page.locator('.verification-table [data-verification-mode="review"]').first().click();
        const modal = h.page.locator(".verification-report-overlay .mk-card");
        await modal.locator(".verification-phase-list .sub-phase").nth(5).waitFor();
        await capture(modal, directory, "verification-review");
        await h.page.locator(kind === "manager" ? "#verification-im-remarks" : "#verification-compliance-remarks").fill(kind === "manager" ? IM_REMARKS : FINAL_REMARKS);
        await modal.locator(".mk-body").evaluate(element => { element.scrollTop = element.scrollHeight; });
        await capture(modal, directory, "verification-complete");
        await modal.locator(".mk-footer").getByRole("button", { name: "Close", exact: true }).click();
        h.state.complete({ requestId: "10000000-0000-4000-8000-000000000011", revision, remarks: FINAL_REMARKS });
        await h.go("reports");
        await h.page.locator("#dashboard-sidebar").getByRole("button", { name: "Reports", exact: true }).waitFor();
        await capture(h.page.locator("#dashboard-sidebar"), directory, "reports-sidebar");
        await h.go("records");
        await h.page.locator(".records-table tbody").getByRole("button", { name: "Reports", exact: true }).waitFor();
        await capture(h.page.locator(".records-table"), directory, "records-list");
        await h.page.locator(".records-table tbody").getByRole("button", { name: "Reports", exact: true }).click();
        const history = h.page.locator(".onboarding-reports-history-overlay .mk-card");
        await history.locator(".onboarding-report-reader-list [data-report-id]").first().waitFor();
        await capture(history, directory, "records-reports");
        await history.locator(".mk-footer").getByRole("button", { name: "Final Onboarding Report", exact: true }).click();
        await modal.locator(".verification-phase-list .sub-phase").nth(5).waitFor();
        await modal.locator(".mk-body").evaluate(element => { element.scrollTop = element.scrollHeight; });
        await capture(modal, directory, "verification-final");
        await h.assertClean();
      } finally { await h.context.close(); }
    }
    fs.writeFileSync(path.join(evidence, "manifest.json"), JSON.stringify({ captures, fixturesOnly: true }, null, 2));
    console.log(`Captured ${captures.length} verification/Records guide screenshots with intercepted fixture APIs.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error);process.exitCode = 1; });
