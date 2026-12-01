// Browser-side WhatsApp click tracking. Each click is:
//   1. pushed to GTM's dataLayer as `whatsapp_click` (set it up as a conversion in GTM / GA4 / Google Ads), and
//   2. beaconed to /api/whatsapp-click, which forwards it to Tech-Vedha-admin → WhatsApp clicks.
// WhatsApp never tells us who clicked, so only the page, button and visit source are recorded.

const ATTRIBUTION_KEY = "tv_wa_attribution";
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;

export interface Attribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  /** Host of the external site the visit started from ("instagram.com"). */
  referrer?: string;
}

/** True for wa.me / api.whatsapp.com links. */
export function isWhatsAppHref(href: string): boolean {
  try {
    const host = new URL(href, "https://x.invalid").hostname.toLowerCase();
    return host === "wa.me" || host === "api.whatsapp.com" || host === "whatsapp.com" || host === "web.whatsapp.com";
  } catch {
    return false;
  }
}

function readAttribution(): Attribution {
  try {
    return JSON.parse(sessionStorage.getItem(ATTRIBUTION_KEY) ?? "{}") as Attribution;
  } catch {
    return {};
  }
}

/**
 * Remembers where this visit came from, so a click three pages later still credits the ad or site that brought the
 * visitor. New UTM tags replace older ones; otherwise the first external referrer of the session is kept.
 */
export function captureAttribution(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    const [utmSource, utmMedium, utmCampaign] = UTM_KEYS.map((key) => params.get(key)?.trim().slice(0, 150) || undefined);
    if (utmSource) {
      sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify({ utmSource, utmMedium, utmCampaign } satisfies Attribution));
      return;
    }
    if (sessionStorage.getItem(ATTRIBUTION_KEY)) return;
    let referrer: string | undefined;
    if (document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, "");
      if (host && host !== window.location.hostname.replace(/^www\./, "")) referrer = host;
    }
    sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify({ referrer } satisfies Attribution));
  } catch {
    // Storage blocked (private mode, cookies off): clicks are still counted, just without a source.
  }
}

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
  }
}

/** Records one WhatsApp click. `button` names what was clicked, e.g. "Footer — WhatsApp us". */
export function trackWhatsAppClick(button: string): void {
  const page = window.location.pathname;
  const label = button.replace(/\s+/g, " ").trim().slice(0, 120) || "WhatsApp";
  const attribution = readAttribution();

  try {
    (window.dataLayer ??= []).push({ event: "whatsapp_click", whatsapp_button: label, page_path: page });
  } catch {
    // GTM not loaded or dataLayer replaced: the admin still gets the click below.
  }

  const body = JSON.stringify({ page, button: label, ...attribution });
  try {
    // sendBeacon survives the page being left (wa.me links can open in the same tab on phones).
    if (navigator.sendBeacon?.("/api/whatsapp-click", new Blob([body], { type: "application/json" }))) return;
  } catch {
    // Fall through to fetch.
  }
  fetch("/api/whatsapp-click", {
    method: "POST",
    body,
    headers: { "Content-Type": "application/json" },
    keepalive: true,
  }).catch(() => {});
}

/** Readable name for a clicked WhatsApp link: its own label, prefixed with where on the page it sits. */
export function describeWhatsAppLink(link: HTMLAnchorElement): string {
  const own =
    link.dataset.waLabel ||
    link.getAttribute("aria-label") ||
    // innerText keeps the break between stacked lines ("WhatsApp" / "Chat with our team"); textContent would glue them.
    (link.innerText || link.textContent || "").replace(/\s+/g, " ").trim() ||
    link.title ||
    "WhatsApp";
  const area = link.closest("footer")
    ? "Footer"
    : link.closest("header")
      ? "Header"
      : link.closest("dialog, [role='dialog']")
        ? "Pop-up"
        : link.closest("[data-wa-area]")?.getAttribute("data-wa-area") || "";
  return area ? `${area} — ${own}` : own;
}
