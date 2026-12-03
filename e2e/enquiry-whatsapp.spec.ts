import { expect, test, type Locator, type Page, type Request } from "@playwright/test";

// CF-07: "Send on WhatsApp instead" must (1) open WhatsApp with the details, (2) send the enquiry to the admin as a
// lead marked via=whatsapp, and (3) say WhatsApp is open, never "Enquiry sent".
// Writes nothing: the save request is captured and blocked here, and WhatsApp itself is never loaded.

/** Blocks wa.me / WhatsApp click tracking, and captures the enquiry Server Action instead of letting it reach the admin. */
async function stubOutside(page: Page) {
  const actions: Request[] = [];
  await page.context().route(/wa\.me|whatsapp\.com/, (route) => route.fulfill({ status: 200, body: "WhatsApp" }));
  await page.route("**/api/whatsapp-click", (route) => route.fulfill({ status: 204 }));
  await page.route("**/*", (route) => {
    const req = route.request();
    if (req.method() === "POST" && req.headers()["next-action"]) {
      actions.push(req);
      return route.abort();
    }
    return route.fallback();
  });
  return actions;
}

async function fillContactForm(form: Locator) {
  // Checkboxes are visually hidden (custom boxes): tick through the label.
  await form.locator('button[aria-expanded="false"]').first().click();
  await form.locator('label:has(input[name="service"])').first().click();
  await form.locator('[name="name"]').fill("Audit Tester WhatsApp");
  await form.locator('[name="company"]').fill("Audit Co");
  await form.locator('[name="phone"]').fill("9876500002");
  await form.locator('[name="email"]').fill("e2e-audit@audit.invalid");
  await form.locator('[name="city"]').fill("Pune");
  await form.locator('[name="timeframe"]').selectOption({ index: 1 });
}

async function sendOnWhatsApp(page: Page, form: Locator, actions: Request[]) {
  const opened = page.context().waitForEvent("page");
  await form.getByRole("button", { name: /whatsapp/i }).click();
  const whatsapp = await opened;
  expect(whatsapp.url()).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
  expect(decodeURIComponent(new URL(whatsapp.url()).searchParams.get("text") ?? "")).toContain("Audit Tester WhatsApp");
  await whatsapp.close();

  await expect.poll(() => actions.length).toBeGreaterThan(0);
  const body = actions[0].postData() ?? "";
  expect(body).toMatch(/name="(?:_\d+_)?via"\r\n\r\nwhatsapp/);
  expect(body).toContain("Audit Tester WhatsApp");
  return body;
}

test("contact page: Send on WhatsApp saves the lead and says WhatsApp is open", async ({ page }) => {
  const actions = await stubOutside(page);
  await page.goto("/contact");
  const form = page.locator("main form").filter({ has: page.locator('[name="timeframe"]') }).first();
  await fillContactForm(form);

  const body = await sendOnWhatsApp(page, form, actions);
  expect(body).toMatch(/name="(?:_\d+_)?origin"\r\n\r\ncontact/);

  await expect(form.getByText(/WhatsApp opened/i)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Enquiry sent" })).toHaveCount(0);
  // The details stay in the form, so the visitor can send them again.
  await expect(form.locator('[name="name"]')).toHaveValue("Audit Tester WhatsApp");
});

test("Start a project pop-up: Send on WhatsApp saves the lead as the pop-up's", async ({ page }) => {
  const actions = await stubOutside(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const dialog = page.getByRole("dialog").filter({ has: page.locator('[name="timeframe"]') });
  // The pop-up opens once the page is interactive; retry the click until it does.
  await expect(async () => {
    await page.locator("[data-start-project]:visible").first().click();
    await expect(dialog).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  const form = dialog.locator("form");
  await fillContactForm(form);

  const body = await sendOnWhatsApp(page, form, actions);
  expect(body).toMatch(/name="(?:_\d+_)?origin"\r\n\r\npopup/);

  await expect(form.getByText(/WhatsApp opened/i)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Enquiry sent" })).toHaveCount(0);
});
