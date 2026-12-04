import { NextRequest, NextResponse } from "next/server";
import { HAS_ADMIN, adminUrl, sharedSecret } from "@/lib/adminApi";
import { fromThisSite } from "@/lib/sameSite";

// Receives one page visit from the browser (lib/pageViewTracking.ts) and forwards it to Tech-Vedha-Admin
// (POST /api/page-views) with the shared secret, which must never reach the browser. Always answers 204:
// counting is best-effort and must never affect the visitor.

const MAX_BODY = 500;
const done = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest) {
  const secret = sharedSecret();
  if (!HAS_ADMIN || !secret || !fromThisSite(req)) return done();

  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > MAX_BODY) return done();
  let page: unknown;
  try {
    page = (JSON.parse(raw) as { page?: unknown })?.page;
  } catch {
    return done();
  }
  if (typeof page !== "string" || !page.startsWith("/")) return done();

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "";
  try {
    const res = await fetch(adminUrl("/api/page-views"), {
      method: "POST",
      body: JSON.stringify({ page }),
      headers: { "Content-Type": "application/json", "x-revalidate-secret": secret, ...(ip && { "x-site-client-ip": ip }) },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) console.error(`[page-view] admin answered HTTP ${res.status}`);
  } catch (error) {
    console.error(`[page-view] admin unavailable: ${error instanceof Error ? error.message : String(error)}`);
  }
  return done();
}
