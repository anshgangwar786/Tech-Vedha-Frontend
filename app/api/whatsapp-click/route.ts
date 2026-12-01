import { NextRequest, NextResponse } from "next/server";
import { HAS_ADMIN, adminUrl, sharedSecret } from "@/lib/adminApi";

// Receives a WhatsApp click from the browser (lib/whatsappTracking.ts) and forwards it to Tech-Vedha-Admin
// (POST /api/whatsapp-clicks) with the shared secret, which must never reach the browser. Always answers 204:
// tracking is best-effort and must never affect the visitor.

const MAX_BODY = 2_000;
const done = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/** Only this site's own pages may report clicks (blocks other sites posting here). */
function fromThisSite(req: NextRequest): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const secret = sharedSecret();
  if (!HAS_ADMIN || !secret || !fromThisSite(req)) return done();

  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > MAX_BODY) return done();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return done();
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return done();

  // Only the known fields go on; the admin trims and validates them again.
  const pick = body as Record<string, unknown>;
  const payload = Object.fromEntries(
    ["page", "button", "utmSource", "utmMedium", "utmCampaign", "referrer"]
      .filter((key) => typeof pick[key] === "string")
      .map((key) => [key, pick[key]]),
  );

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "";
  try {
    const res = await fetch(adminUrl("/api/whatsapp-clicks"), {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "Content-Type": "application/json", "x-revalidate-secret": secret, ...(ip && { "x-site-client-ip": ip }) },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) console.error(`[whatsapp-click] admin answered HTTP ${res.status}`);
  } catch (error) {
    console.error(`[whatsapp-click] admin unavailable: ${error instanceof Error ? error.message : String(error)}`);
  }
  return done();
}
