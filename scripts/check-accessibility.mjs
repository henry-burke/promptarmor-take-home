import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createRequire } from "node:module";
const axe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const base = process.env.QA_ORIGIN;
assert.match(base ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({ channel: "chrome" });
const issues = [];
async function audit(page, name) {
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 850 });
    await page.addScriptTag({ path: axe });
    const { violations } = await page.evaluate(() =>
      window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      }),
    );
    for (const item of violations)
      issues.push([
        name,
        width,
        item.id,
        item.nodes[0].target,
        item.nodes[0].failureSummary,
      ]);
    if (
      !(await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ))
    )
      issues.push([name, width, "overflow"]);
  }
}
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(base + "/login");
  await audit(page, "login");
  await page.locator('button[value="REVIEWER"]').click();
  await page.waitForURL(base + "/queue");
  await audit(page, "queue");
  await page.locator("summary").first().click();
  await audit(page, "inbox");
  await page.locator("summary").first().click();
  await page.getByRole("link", { name: "Auto-flagged" }).click();
  await page.waitForURL(/metric=flagged/);
  await page.locator("tbody a").first().click();
  await page.getByText("Audit timeline").waitFor();
  await audit(page, "detail");
  await page.goto(base + "/queue?status=IN_REVIEW");
  await page.locator("tbody a").first().click();
  await page.getByText("Audit timeline").waitFor();
  await audit(page, "review");
  await page.getByText("Attach a quote with the keyboard").click();
  const copy = page.locator("textarea[readonly]");
  await copy.focus();
  await copy.press("Control+Home");
  await copy.press("Shift+End");
  await page.locator("input[name=quote]").waitFor({ state: "attached" });
  await page.goto(base + "/queue?status=ALL");
  await page
    .getByRole("link", { name: "Everyday cashback", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Compare versions" }).click();
  await audit(page, "comparison");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Expand creative" }).click();
  await audit(page, "preview");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(base + "/login");
  await page.locator('button[value="SUBMITTER"]').click();
  await page.waitForURL(base + "/queue");
  await page.goto(base + "/submissions/new");
  await audit(page, "intake");
  await page.locator("[name=title]").fill("Private tab draft");
  await page.getByText(/Draft saved/).waitFor();
  await page.reload();
  assert.equal(await page.inputValue("[name=title]"), "Private tab draft");
  const second = await browser.newPage();
  await second.goto(base + "/login");
  await second.locator('button[value="SUBMITTER"]').click();
  await second.waitForURL(base + "/queue");
  await second.goto(base + "/submissions/new");
  assert.equal(await second.inputValue("[name=title]"), "");
  console.log("Draft restoration and session isolation passed");
  console.log(JSON.stringify(issues));
  assert.equal(issues.length, 0);
} finally {
  await browser.close();
}
