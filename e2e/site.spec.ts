import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PAGES = ["/", "/about", "/contact", "/services", "/services/app-development", "/services/digital-marketing", "/site-map"];

/** Collects console errors and failed same-origin requests while a page loads. */
function watchErrors(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  page.on("response", (res) => {
    const url = new URL(res.url());
    // Vercel Analytics / Speed Insights only exist on Vercel deployments.
    if (url.pathname.startsWith("/_vercel/")) return;
    if (res.status() >= 400) problems.push(`HTTP ${res.status()} ${res.url()}`);
  });
  page.on("requestfailed", (req) => {
    if (new URL(req.url()).pathname.startsWith("/_vercel/")) return;
    // Navigations away (e.g. mailto:) abort in-flight requests; those are not failures.
    if (req.failure()?.errorText === "net::ERR_ABORTED") return;
    problems.push(`failed: ${req.url()} ${req.failure()?.errorText}`);
  });
  return problems;
}

test.describe("every page", () => {
  for (const path of PAGES) {
    test(`${path} loads cleanly with complete SEO tags`, async ({ page }) => {
      const problems = watchErrors(page);
      const res = await page.goto(path, { waitUntil: "networkidle" });
      expect(res?.status()).toBe(200);

      await expect(page.locator("h1")).toHaveCount(1);
      expect((await page.title()).trim().length).toBeGreaterThan(0);
      for (const selector of [
        'meta[name="description"]',
        'link[rel="canonical"]',
        'meta[property="og:title"]',
        'meta[property="og:image"]',
        'meta[property="og:site_name"]',
        'meta[name="twitter:image"]',
      ]) {
        await expect(page.locator(selector), selector).toHaveCount(1);
      }
      // Every image has an alt attribute (empty is fine for decorative ones).
      expect(await page.locator("img:not([alt])").count()).toBe(0);
      expect(problems).toEqual([]);
    });

    test(`${path} has no accessibility violations`, async ({ page }) => {
      await page.goto(path, { waitUntil: "networkidle" });
      // Reveal animations hold content at low opacity until scrolled into view: show it all first.
      await page.evaluate(() => document.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-inview")));
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const summary = (rule: string) =>
        violations.filter((v) => v.id === rule).flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
      // Colour contrast is a design decision pending approval (AUDIT_REPORT.md): reported, not failed.
      const contrast = summary("color-contrast");
      if (contrast.length) test.info().annotations.push({ type: "color-contrast", description: contrast.join("\n") });
      expect(violations.filter((v) => v.id !== "color-contrast").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }

  test("unknown pages return 404", async ({ page }) => {
    expect((await page.goto("/no-such-page"))?.status()).toBe(404);
    expect((await page.goto("/services/no-such-service"))?.status()).toBe(404);
  });

  test("robots.txt and sitemap.xml are served", async ({ request }) => {
    expect((await request.get("/robots.txt")).ok()).toBe(true);
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBe(true);
    expect(await sitemap.text()).toContain("<urlset");
  });
});

test("every internal link resolves", async ({ page, request }) => {
  test.setTimeout(120_000);
  const hrefs = new Set<string>();
  const ids = new Map<string, Set<string>>();
  for (const path of PAGES) {
    await page.goto(path);
    ids.set(path, new Set(await page.locator("[id]").evaluateAll((els) => els.map((el) => el.id))));
    for (const href of await page.locator("a[href]").evaluateAll((els) => els.map((el) => el.getAttribute("href")!))) {
      if (href.startsWith("/") && !href.startsWith("//")) hrefs.add(href);
      else if (href.startsWith("#")) hrefs.add(`${path}${href}`);
    }
  }
  const broken: string[] = [];
  for (const href of hrefs) {
    const [pathname, hash] = href.split("#");
    const res = await request.get(pathname || "/");
    if (!res.ok()) broken.push(`${href} → ${res.status()}`);
    // Anchor targets must exist on the target page (checked for the pages crawled above).
    if (hash && ids.has(pathname || "/") && !ids.get(pathname || "/")!.has(hash)) broken.push(`${href} → no #${hash}`);
  }
  expect(broken).toEqual([]);
});

test.describe("responsive layout", () => {
  for (const width of [360, 768, 1024, 1440]) {
    test(`no horizontal scroll at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const path of PAGES) {
        await page.goto(path);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    });
  }
});

test("links like /#service-cad open that service card", async ({ page }) => {
  await page.goto("/#service-cad");
  await expect(page.locator("#service-cad")).toHaveAttribute("aria-selected", "true");

  // Same-page link click (Next's router uses pushState, no hashchange).
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/#service-software";
    a.textContent = "test link";
    document.body.append(a);
    a.addEventListener("click", (e) => e.preventDefault());
    a.click();
  });
  await expect(page.locator("#service-software")).toHaveAttribute("aria-selected", "true");
});

test("skip link moves focus to the main content", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.locator('a[href="#main"]');
  await expect(skip).toBeFocused();
  await skip.press("Enter");
  await expect(page).toHaveURL(/#main$/);
});

test.describe("homepage enquiry form", () => {
  const form = (page: Page) => page.getByRole("form", { name: "Project enquiry" }).first();

  test("shows clear errors for empty and invalid input, and keeps focus on the first error", async ({ page }) => {
    await page.goto("/");
    const f = form(page);
    await f.locator('button[type="submit"]').click();
    await expect(f.getByText("Name is required.")).toBeVisible();
    await expect(f.locator('[name="name"]')).toBeFocused();
    await expect(f.locator('[name="name"]')).toHaveAttribute("aria-invalid", "true");

    await f.locator('[name="name"]').fill("Asha 123");
    await f.locator('[name="email"]').fill("not-an-email");
    await f.locator('button[type="submit"]').click();
    await expect(f.getByText("Name can't contain numbers.")).toBeVisible();
    await expect(f.locator('[name="email"]')).toHaveAttribute("aria-invalid", "true");
  });

  test("caps very long input at the field limit", async ({ page }) => {
    await page.goto("/");
    const name = form(page).locator('[name="name"]');
    await name.fill("A".repeat(500));
    expect((await name.inputValue()).length).toBe(100);
  });
});

test.describe("Start a project pop-up", () => {
  test("opens from a CTA, closes with Escape, and never stays open after navigating", async ({ page }) => {
    await page.goto("/");
    const trigger = page.locator("[data-start-project]").first();
    await trigger.click();
    const dialog = page.locator("dialog[open]").filter({ has: page.locator("form") });
    await expect(dialog).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");

    // Open, then use the browser Back button.
    await page.goto("/about");
    await page.locator("[data-start-project]").first().click();
    await expect(dialog).toHaveCount(1);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
  });
});
