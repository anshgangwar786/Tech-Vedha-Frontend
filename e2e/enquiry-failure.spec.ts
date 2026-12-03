import { expect, test, type Page } from "@playwright/test";

// BUG-01: when the enquiry is NOT saved (server error, network failure), the visitor must never see "Enquiry sent".
// The Server Action call (a POST with a `next-action` header) is failed in the browser, so nothing reaches the admin.

type Failure = "500" | "offline" | "hang";

async function failServerActions(page: Page, how: Failure) {
  await page.route("**/*", (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return route.continue();
    if (how === "hang") return; // never answered: the form's own timeout must take over
    return how === "500" ? route.fulfill({ status: 500, body: "Internal Server Error" }) : route.abort("internetdisconnected");
  });
}

for (const how of ["500", "offline"] as const) {
  test(`homepage enquiry shows an error and keeps the data (${how})`, async ({ page }) => {
    await page.goto("/");
    await failServerActions(page, how);
    const form = page.getByRole("form", { name: "Project enquiry" }).first();
    await form.locator('[name="name"]').fill("Failure Tester");
    await form.locator('[name="phone"]').fill("9876500000");
    await form.locator('[name="email"]').fill("e2e-failure@audit.invalid");
    await form.locator('[name="message"]').fill("Should not be lost");
    await form.locator('button[type="submit"]').click();

    await expect(form.getByText("couldn’t send your enquiry")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("dialog", { name: "Enquiry sent" })).toHaveCount(0);
    await expect(form.locator('[name="name"]')).toHaveValue("Failure Tester");
    await expect(form.locator('[name="message"]')).toHaveValue("Should not be lost");
    await expect(form.getByRole("link", { name: "Email us these details" })).toHaveAttribute("href", /^mailto:/);
    await expect(form.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute("href", /wa\.me/);
  });

  test(`contact page enquiry shows an error and keeps the data (${how})`, async ({ page }) => {
    await page.goto("/contact");
    await failServerActions(page, how);
    const form = page.locator("main form").filter({ has: page.locator('[name="timeframe"]') }).first();
    await form.locator('button[aria-expanded="false"]').first().click();
    await form.locator('label:has(input[name="service"])').first().click();
    await form.locator('[name="name"]').fill("Failure Tester");
    await form.locator('[name="company"]').fill("Audit Co");
    await form.locator('[name="phone"]').fill("9876500001");
    await form.locator('[name="email"]').fill("e2e-failure@audit.invalid");
    await form.locator('[name="city"]').fill("Pune");
    await form.locator('[name="timeframe"]').selectOption({ index: 1 });
    await form.locator('button[type="submit"]').click();

    await expect(form.getByText("couldn’t send your enquiry")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("dialog", { name: "Enquiry sent" })).toHaveCount(0);
    await expect(form.locator('[name="name"]')).toHaveValue("Failure Tester");
    await expect(form.locator('[name="company"]')).toHaveValue("Audit Co");
    await expect(form.getByRole("link", { name: "Email us these details" })).toHaveAttribute("href", /^mailto:/);
  });
}

async function fillContactForm(page: Page) {
  const form = page.locator("main form").filter({ has: page.locator('[name="timeframe"]') }).first();
  await form.locator('button[aria-expanded="false"]').first().click();
  await form.locator('label:has(input[name="service"])').first().click();
  await form.locator('[name="name"]').fill("Failure Tester");
  await form.locator('[name="company"]').fill("Audit Co");
  await form.locator('[name="phone"]').fill("9876500001");
  await form.locator('[name="email"]').fill("e2e-failure@audit.invalid");
  await form.locator('[name="city"]').fill("Pune");
  await form.locator('[name="timeframe"]').selectOption({ index: 1 });
  return form;
}

test("contact enquiry that never gets an answer times out into an error, not success", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/contact");
  await failServerActions(page, "hang");
  const form = await fillContactForm(page);
  await form.locator('button[type="submit"]').click();
  await expect(form.getByText("couldn’t send your enquiry")).toBeVisible({ timeout: 35_000 });
  await expect(page.getByRole("dialog", { name: "Enquiry sent" })).toHaveCount(0);
  await expect(form.locator('[name="name"]')).toHaveValue("Failure Tester");
});

test("WhatsApp send does not claim the enquiry was sent when saving it fails", async ({ page, context }) => {
  await context.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "whatsapp" }));
  await context.route("https://api.whatsapp.com/**", (route) => route.fulfill({ status: 200, body: "whatsapp" }));
  await page.goto("/contact");
  await failServerActions(page, "500");
  const form = await fillContactForm(page);
  const popup = page.waitForEvent("popup");
  await form.getByRole("button", { name: /WhatsApp/ }).first().click();
  await popup;
  await expect(form.locator('button[type="submit"]')).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await expect(form.getByText("WhatsApp opened")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Enquiry sent" })).toHaveCount(0);
  await expect(form.locator('[name="name"]')).toHaveValue("Failure Tester");
});

test("Start a project pop-up shows an error and keeps the data when saving fails", async ({ page }) => {
  await page.goto("/");
  await failServerActions(page, "500");
  await page.locator("[data-start-project]").first().click();
  const dialog = page.locator("dialog[open]").filter({ has: page.locator("form") });
  await expect(dialog).toHaveCount(1);
  const form = dialog.locator("form");
  await form.locator('button[aria-expanded="false"]').first().click();
  await form.locator('label:has(input[name="service"])').first().click();
  await form.locator('[name="name"]').fill("Popup Tester");
  await form.locator('[name="company"]').fill("Audit Co");
  await form.locator('[name="phone"]').fill("9876500002");
  await form.locator('[name="email"]').fill("e2e-failure@audit.invalid");
  await form.locator('[name="city"]').fill("Pune");
  await form.locator('[name="timeframe"]').selectOption({ index: 1 });
  await form.locator('button[type="submit"]').click();

  await expect(form.getByText("couldn’t send your enquiry")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("dialog", { name: "Enquiry sent" })).toHaveCount(0);
  await expect(form.locator('[name="name"]')).toHaveValue("Popup Tester");
  await expect(form.getByRole("link", { name: "Email us these details" })).toHaveAttribute("href", /^mailto:/);
});
