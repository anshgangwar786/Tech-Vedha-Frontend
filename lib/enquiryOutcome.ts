import type { EnquiryResult } from "@/app/actions/enquiry";

/**
 * How long the browser waits for the enquiry Server Action. The action itself gives up on the admin after
 * ADMIN_TIMEOUT_MS + 5s (15s); this is a backstop for when the website's own server never answers.
 */
export const ENQUIRY_CLIENT_TIMEOUT_MS = 25_000;

/** "Not saved, the server could not be reached": the form shows an error and offers email/WhatsApp. */
const NOT_SAVED: EnquiryResult = { ok: false, message: "", fallback: true };

/**
 * Settles an enquiry Server Action call into a result the form can trust. Only a reply with `ok === true` counts
 * as saved. A rejection (offline, HTTP error), a timeout, or a missing/malformed reply all come back as not saved,
 * so the "Enquiry sent" message can never be shown for a lead that did not reach the admin.
 */
export async function settleEnquiry(
  call: Promise<EnquiryResult>,
  timeoutMs: number = ENQUIRY_CLIENT_TIMEOUT_MS,
): Promise<EnquiryResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<EnquiryResult>((resolve) => {
    timer = setTimeout(() => resolve(NOT_SAVED), timeoutMs);
  });
  try {
    const result = await Promise.race([call.catch(() => NOT_SAVED), timeout]);
    if (!result || typeof result !== "object") return NOT_SAVED;
    if (result.ok === true) return { ok: true, message: typeof result.message === "string" ? result.message : "" };
    const message = typeof result.message === "string" ? result.message : "";
    const fieldErrors =
      result.fieldErrors && typeof result.fieldErrors === "object" && Object.keys(result.fieldErrors).length
        ? result.fieldErrors
        : undefined;
    // A refusal with nothing for the visitor to correct is treated as a server failure (offer email/WhatsApp).
    if (result.fallback === true || (!message && !fieldErrors)) return NOT_SAVED;
    return { ok: false, message, fallback: false, ...(fieldErrors && { fieldErrors }) };
  } finally {
    clearTimeout(timer);
  }
}
