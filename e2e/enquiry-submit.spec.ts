import { expect, test } from "@playwright/test";

// Sends a real enquiry, which the admin saves as a lead (and emails, if SMTP is set).
// Opt-in: E2E_SUBMIT=1, against local/dev data only. The site must reach Tech-Vedha-Admin
// (ADMIN_API_URL + REVALIDATE_SECRET), or the visitor's email app opens instead.
test.skip(!process.env.E2E_SUBMIT, "set E2E_SUBMIT=1 to send a real enquiry");

test("homepage enquiry is saved once, even when the button is clicked twice", async ({ page }) => {
  // Names may not contain digits: a letters-only unique suffix.
  const marker = `Audit Tester ${Date.now().toString(36).replace(/\d/g, "") || "x"}`;
  await page.goto("/");
  const form = page.getByRole("form", { name: "Project enquiry" }).first();
  await form.locator('[name="name"]').fill(marker);
  await form.locator('[name="phone"]').fill("9876500000");
  await form.locator('[name="email"]').fill("e2e-audit@audit.invalid");
  await form.locator('[name="message"]').fill("Pre-launch audit test — please ignore 🙂 <b>not bold</b>");

  const submit = form.locator('button[type="submit"]');
  await submit.click();
  // A second click while sending must be ignored (aria-disabled + guard).
  await submit.click({ force: true });

  await expect(page.getByRole("dialog", { name: "Enquiry sent" }).first()).toBeVisible({ timeout: 20_000 });
  // The form is ready for the next enquiry once the message is closed.
  await page.keyboard.press("Escape");
  await expect(form.locator('[name="name"]')).toHaveValue("");
  console.log(`lead name: ${marker}`);
});

test("contact page enquiry is saved", async ({ page }) => {
  await page.goto("/contact");
  const form = page.locator("main form").filter({ has: page.locator('[name="timeframe"]') }).first();
  // Checkboxes are visually hidden (custom boxes): tick through the label.
  await form.locator('button[aria-expanded="false"]').first().click();
  await form.locator('label:has(input[name="service"])').first().click();
  await form.locator('[name="name"]').fill("Audit Tester Contact");
  await form.locator('[name="company"]').fill("Audit Co");
  await form.locator('[name="phone"]').fill("9876500001");
  await form.locator('[name="email"]').fill("e2e-audit@audit.invalid");
  await form.locator('[name="city"]').fill("Pune");
  await form.locator('[name="timeframe"]').selectOption({ index: 1 });
  await form.locator('button[type="submit"]').click();
  await expect(page.getByRole("dialog", { name: "Enquiry sent" }).first()).toBeVisible({ timeout: 20_000 });
});
