// Counts page visits for the admin's Page Performance report (visits vs leads per page).
// Each page counts once per browser tab: refreshing or coming back to it in the same tab doesn't add another visit.
// Nothing about the visitor is sent, only the page's path.

const SEEN_KEY = "tv_pv_seen";

function seenPaths(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/** Records one visit to `path` ("/services/seo"), unless this tab already counted it. */
export function trackPageView(path: string): void {
  // Automated browsers (test runners, scrapers that admit it) aren't visitors.
  if (navigator.webdriver) return;
  const page = path.length > 1 ? path.replace(/\/+$/, "") : path;
  const seen = seenPaths();
  if (seen.has(page)) return;
  try {
    seen.add(page);
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-100)));
  } catch {
    // Storage blocked (private mode): the visit is still counted, refreshes may count again.
  }

  const body = JSON.stringify({ page });
  try {
    if (navigator.sendBeacon?.("/api/page-view", new Blob([body], { type: "application/json" }))) return;
  } catch {
    // Fall through to fetch.
  }
  fetch("/api/page-view", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(
    () => {},
  );
}
