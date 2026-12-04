"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { trackPageView } from "@/lib/pageViewTracking";

/** Counts a visit on every page the visitor opens, including moves between pages without a reload. Renders nothing. */
export default function PageViewTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname) trackPageView(pathname);
  }, [pathname]);
  return null;
}
