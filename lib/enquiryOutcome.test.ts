import { afterEach, describe, expect, it, vi } from "vitest";
import type { EnquiryResult } from "@/app/actions/enquiry";
import { settleEnquiry } from "./enquiryOutcome";

const NOT_SAVED = { ok: false, message: "", fallback: true };

describe("settleEnquiry (BUG-01: success only when the lead is saved)", () => {
  afterEach(() => vi.useRealTimers());

  it("should report saved only when the action answers ok: true", async () => {
    await expect(settleEnquiry(Promise.resolve({ ok: true, message: "In" }))).resolves.toEqual({ ok: true, message: "In" });
  });

  it("should report not saved when the call rejects (offline or HTTP 500)", async () => {
    await expect(settleEnquiry(Promise.reject(new TypeError("Failed to fetch")))).resolves.toEqual(NOT_SAVED);
    await expect(settleEnquiry(Promise.reject(new Error("HTTP 500")))).resolves.toEqual(NOT_SAVED);
  });

  it("should report not saved when the action never answers", async () => {
    vi.useFakeTimers();
    const pending = settleEnquiry(new Promise<EnquiryResult>(() => {}), 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(pending).resolves.toEqual(NOT_SAVED);
  });

  it("should treat a missing or malformed reply as not saved", async () => {
    await expect(settleEnquiry(Promise.resolve(undefined as unknown as EnquiryResult))).resolves.toEqual(NOT_SAVED);
    await expect(settleEnquiry(Promise.resolve({ ok: "true" } as unknown as EnquiryResult))).resolves.toEqual(NOT_SAVED);
    await expect(settleEnquiry(Promise.resolve({ ok: 1 } as unknown as EnquiryResult))).resolves.toEqual(NOT_SAVED);
  });

  it("should pass validation answers through without marking them as a server failure", async () => {
    const reply = { ok: false, message: "Check the form", fieldErrors: { email: "Bad email" } };
    await expect(settleEnquiry(Promise.resolve(reply))).resolves.toEqual({ ...reply, fallback: false });
  });

  it("should pass a rate-limit message through", async () => {
    const reply = { ok: false, message: "Too many enquiries, try later" };
    await expect(settleEnquiry(Promise.resolve(reply))).resolves.toEqual({ ...reply, fallback: false });
  });

  it("should treat ok: false with nothing to correct as not saved", async () => {
    await expect(settleEnquiry(Promise.resolve(NOT_SAVED))).resolves.toEqual(NOT_SAVED);
    await expect(settleEnquiry(Promise.resolve({ ok: false, message: "" }))).resolves.toEqual(NOT_SAVED);
  });
});
