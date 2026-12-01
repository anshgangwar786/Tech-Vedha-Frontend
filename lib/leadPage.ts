/**
 * Tells the admin which page an enquiry was sent from (Leads → Page). Sent with every enquiry form:
 * `page` is the path ("/services/app-development") and `pageName` the page's own name as shown in its
 * breadcrumb ("App Development"), so the admin can flag the lead "Service page: App Development".
 */
export function setLeadPage(data: FormData) {
  data.set("page", window.location.pathname);
  const name = document.querySelector("[data-breadcrumb-current]")?.textContent?.trim();
  if (name) data.set("pageName", name.slice(0, 120));
}
