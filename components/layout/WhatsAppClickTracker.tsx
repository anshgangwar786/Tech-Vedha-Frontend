"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { captureAttribution, describeWhatsAppLink, isWhatsAppHref, trackWhatsAppClick } from "@/lib/whatsappTracking";

/**
 * Counts clicks on every WhatsApp link on the site (wa.me), wherever it is rendered, with one listener on the
 * document, so new buttons are tracked without changes. Renders nothing. See lib/whatsappTracking.ts.
 */
export default function WhatsAppClickTracker() {
  const pathname = usePathname();

  // UTM tags can arrive on any page (an ad's landing page), so check on every navigation.
  useEffect(() => {
    captureAttribution();
  }, [pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // Left, middle and modified clicks all open WhatsApp; right-clicks (context menu) don't.
      if (event.button === 2) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || !isWhatsAppHref(link.href)) return;
      trackWhatsAppClick(describeWhatsAppLink(link));
    };
    // Capture phase: runs even if a component stops the click from bubbling. auxclick covers middle-clicks.
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("auxclick", onClick, true);
    };
  }, []);

  return null;
}
