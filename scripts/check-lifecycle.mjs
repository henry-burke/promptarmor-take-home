// This writes a campaign. Start the local app against an isolated QA database.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.QA_ORIGIN;
assert.match(
  base ?? "",
  /^http:\/\/127\.0\.0\.1:\d+$/,
  "Set QA_ORIGIN to the isolated local server, e.g. http://127.0.0.1:3130",
);
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.locator('[name="' + name + '"]');
async function login(role) {
  const page = await browser.newPage({ timezoneId: "UTC" });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/login");
  await page.locator('button[value="' + role + '"]').click();
  await page.waitForURL(base + "/queue");
  return page;
}
try {
  const affiliate = await login("SUBMITTER");
  const reviewer = await login("REVIEWER");
  async function mobile(page) {
    await page.setViewportSize({ width: 375, height: 812 });
    assert(await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth
    ), "Horizontal overflow on " + page.url());
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await mobile(reviewer);
  const title = "Spring Rewards · " + crypto.randomUUID().slice(0, 8);
  const claim = "Guaranteed approval";
  const terms = " for Spring Rewards. 19.9% APR. Subject to credit approval.";
  await affiliate
    .locator("main")
    .getByRole("link", { name: "New submission" })
    .click();
  await mobile(affiliate);
  await field(affiliate, "title").fill(title);
  affiliate.once("dialog", (dialog) => dialog.dismiss());
  await affiliate.getByRole("link", { name: "Cancel" }).click();
  assert.equal(await field(affiliate, "title").inputValue(), title);
  await field(affiliate, "productLine").selectOption("CREDIT_CARD");
  await field(affiliate, "channel").selectOption("EMAIL");
  await field(affiliate, "launchDate").fill(
    new Date(Date.now() + 86400000).toISOString().slice(0, 16),
  );
  await field(affiliate, "copyText").fill(claim + terms);
  await field(affiliate, "assetUrl").fill("https://example.com/");
  await button(affiliate, "Submit for review").click();
  await affiliate
    .getByText("Copy pre-check · 1 flag", { exact: true })
    .waitFor();
  const url = affiliate.url();
  assert.equal(new URL(url).origin, base);
  assert.equal(await button(affiliate, "Claim review").count(), 0);

  await field(reviewer, "q").fill(title);
  await field(reviewer, "product").selectOption("CREDIT_CARD");
  await field(reviewer, "soon").selectOption("1");
  await button(reviewer, "Apply").click();
  await reviewer.getByRole("link", { name: title }).click();
  await mobile(reviewer);
  await button(reviewer, "Claim review").click();
  await button(reviewer, "Request changes").waitFor();
  // Select the highlighted phrase in the original copy to anchor the comment.
  const mark = reviewer
    .locator("p[tabindex]")
    .getByText(claim, { exact: true });
  await mark.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  });
  assert.equal(await field(reviewer, "quote").inputValue(), claim);
  const comment = "This promise conflicts with the credit approval condition.";
  await reviewer.getByLabel("Comment", { exact: true }).fill(comment);
  await button(reviewer, "Post comment").click();
  await reviewer.getByText(comment, { exact: true }).waitFor();
  const reason = "Invite the reader to apply without promising approval.";
  await field(reviewer, "reason").fill(reason);
  await button(reviewer, "Request changes").click();
  await button(reviewer, "Request changes").waitFor({ state: "detached" });
  await reviewer.getByRole("link", { name: /Back to queue/ }).click();
  await reviewer.waitForURL(/\/queue\?/);
  assert.equal(await field(reviewer, "q").inputValue(), title);
  assert.equal(await field(reviewer, "product").inputValue(), "CREDIT_CARD");
  assert.equal(await field(reviewer, "soon").inputValue(), "1");

  await affiliate.reload();
  await affiliate.getByText(comment, { exact: true }).waitFor();
  await affiliate.getByRole("link", { name: "Revise submission" }).click();
  await field(affiliate, "copyText").fill("Apply" + terms);
  await button(affiliate, "Resubmit v2").click();
  await button(affiliate, "Compare versions").waitFor();
  await reviewer.goto(url);
  await button(reviewer, "Compare versions").click();
  const dialog = reviewer.getByRole("dialog");
  await dialog.getByText("1 resolved", { exact: true }).waitFor();
  assert.equal((await dialog.locator("del").innerText()).trim(), claim);
  assert.equal((await dialog.locator("ins").innerText()).trim(), "Apply");
  await reviewer.keyboard.press("Escape");
  await button(reviewer, "Resume review").click();
  const approve = button(reviewer, "Approve");
  await approve.waitFor();
  assert(await approve.isDisabled());
  const checks = reviewer.locator('input[name^="check-"]');
  assert.equal(await checks.count(), 5);
  for (const check of await checks.all()) await check.check();
  reviewer.once("dialog", (dialog) => dialog.dismiss());
  await approve.click();
  assert(await approve.isEnabled());
  reviewer.once("dialog", (dialog) => dialog.accept());
  await approve.click();
  await reviewer.getByText(/approved v2/i).waitFor();
  await affiliate.reload();
  const audit = affiliate
    .locator("section")
    .filter({ has: affiliate.getByRole("heading", { name: "Audit timeline" }) })
    .last();
  await audit.getByText("Decision record", { exact: true }).last().click();
  assert.match(
    await audit.innerText(),
    /requested changes to v1[\s\S]*approved v2/i,
  );
  assert.equal(await audit.getByText(/^Checked ·/).count(), 5);
  await affiliate.getByRole("link", { name: "v1", exact: true }).click();
  await affiliate.getByText(comment, { exact: true }).waitFor();
  assert.equal(await field(affiliate, "body").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Passed intake, filtered claim, inline feedback, revision, comparison, approval and audit history.",
  );
} finally {
  await browser.close();
}
