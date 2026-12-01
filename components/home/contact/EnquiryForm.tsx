"use client";

import { useCallback, useId, useState } from "react";
import { ArrowRight, ChevronDown, LoaderCircle } from "lucide-react";
import { sendEnquiry } from "@/app/actions/enquiry";
import { setLeadPage } from "@/lib/leadPage";
import { settleEnquiry } from "@/lib/enquiryOutcome";
import { ENQUIRY_FORM_COPY, FAILED_COPY, type EnquiryFormCopy } from "@/data/forms";
import { SITE as BUNDLED_SITE, WHATSAPP_URL as BUNDLED_WHATSAPP_URL } from "@/lib/site";
import { mailtoHref } from "@/lib/utils";
import EnquirySent, { useEnquirySent } from "@/components/ui/EnquirySent";
import { Honeypot } from "@/components/ui/Honeypot";
import { ErrorSlot, FieldError, INVALID_FIELD, useFieldErrors } from "@/components/ui/FieldError";
import { focusFirstError, validateHomepageEnquiry } from "@/lib/formValidation";
import { normalizePhone } from "@/lib/phone";
import PhoneInput from "@/components/ui/PhoneInput";
import CharCount from "@/components/ui/CharCount";

/** Marks a required field, as on the Contact page form. */
const Required = () => (
  <span aria-hidden className="text-brand">
    {" "}
    *
  </span>
);

const label = "text-[13px] font-medium text-fg-muted";
const field =
  "w-full rounded-xl border border-line bg-surface-raised/70 px-4 text-base text-fg transition-colors placeholder:text-fg-subtle hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/30 focus:outline-none " +
  INVALID_FIELD;

/**
 * Enquiry form. Submitting saves the enquiry in Tech-Vedha-Admin (Leads) through a Server Action. "Enquiry sent" is
 * shown ONLY when the action answers ok: true. Any other outcome (offline, error, timeout, ok: false) shows an error,
 * keeps what the visitor typed, and offers email (details filled in, to SITE.email) and WhatsApp instead.
 * Every field is checked before sending (lib/formValidation.ts), with the message shown under the field.
 */
export default function EnquiryForm({
  SITE = BUNDLED_SITE,
  WHATSAPP_URL = BUNDLED_WHATSAPP_URL,
  copy = ENQUIRY_FORM_COPY,
}: {
  SITE?: { email: string };
  WHATSAPP_URL?: string;
  /** Labels, service choices, messages and the "Enquiry sent" pop-up: the page's own copy (admin: that page → Contact). */
  copy?: EnquiryFormCopy;
}) {
  const sent = useEnquirySent();
  const uid = useId();
  const nameId = `${uid}-name`;
  const phoneId = `${uid}-phone`;
  const messageId = `${uid}-message`;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  /** Set when the enquiry could not be saved: other ways to reach us, with the visitor's details filled in. */
  const [alternatives, setAlternatives] = useState<{ email: string; whatsapp: string } | null>(null);
  const failed = copy.failed ?? FAILED_COPY;
  const messages = copy.validation;
  const validate = useCallback((data: FormData) => validateHomepageEnquiry(data, messages), [messages]);
  const { errors, validateForm, formHandlers, fieldProps, errorId, clear, show } = useFieldErrors(validate);

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (sending) return;
    const invalid = validateForm(form);
    if (Object.keys(invalid).length) {
      setError("");
      focusFirstError(form, invalid);
      return;
    }
    const data = new FormData(form);
    // The "Let's talk" section appears on more than the homepage; tell the admin which page this came from.
    setLeadPage(data);
    setSending(true);
    setError("");
    setAlternatives(null);
    // Saved only on ok: true; offline, errors and timeouts come back as not saved (lib/enquiryOutcome.ts).
    const result = await settleEnquiry(sendEnquiry("homepage", data));
    setSending(false);
    if (result.ok === true) {
      clear();
      sent.show(form);
      return;
    }
    // Not saved. The form is left as it is so the visitor can retry or use another way to reach us.
    if (result.fieldErrors && Object.keys(result.fieldErrors).length) {
      show(result.fieldErrors);
      focusFirstError(form, result.fieldErrors);
    }
    if (!result.fallback) {
      setError(result.message || copy.errorMessage);
      return;
    }
    const value = (key: string) => String(data.get(key) ?? "").trim();

    const subject = `${copy.emailSubject}${value("service") ? ` — ${value("service")}` : ""}`;
    const body = [
      `${copy.nameLabel}: ${value("name")}`,
      `${copy.phoneLabel}: ${normalizePhone(value("phone"), value("phoneCountry")) ?? value("phone")}`,
      `${copy.emailLabel}: ${value("email")}`,
      `${copy.serviceLabel}: ${value("service") || copy.emailNoService}`,
      "",
      value("message"),
    ].join("\n");

    setError(failed.message);
    setAlternatives({
      email: mailtoHref(SITE.email, subject, body),
      whatsapp: `${WHATSAPP_URL}?text=${encodeURIComponent(`${subject}\n\n${body}`)}`,
    });
  };

  return (
    <>
      <form
        onSubmit={onSubmit}
        {...formHandlers}
        aria-label={copy.formLabel}
        data-reveal="right"
        className="reveal @container rounded-3xl border border-line bg-glass p-5 backdrop-blur-xl sm:p-9"
      >
        <Honeypot />
        {/* Every field keeps a fixed slot for its message, so errors never change the form's height.
            Two-up only when the form itself is wide enough (it sits in a column on desktop). */}
        <div className="grid gap-x-4 gap-y-3 @md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className={label}>
              {copy.nameLabel}
              <Required />
            </span>
            {/* No maxLength: a pasted name is never cut off; the counter and the check flag anything over 100. */}
            <input id={nameId} name="name" required autoComplete="name" className={`${field} h-12`} {...fieldProps("name")} />
            <ErrorSlot className="-mt-1 flex gap-3">
              <FieldError id={errorId("name")} message={errors.name} />
              <CharCount targetId={nameId} max={100} showFrom={80} />
            </ErrorSlot>
          </label>
          {/* A div, not a <label>: the label would hand clicks to the country drop-down instead of the number box. */}
          <div className="flex flex-col gap-2">
            <label htmlFor={phoneId} className={label}>
              {copy.phoneLabel}
              <Required />
            </label>
            <PhoneInput
              id={phoneId}
              countryLabel={copy.phoneCountryLabel || ENQUIRY_FORM_COPY.phoneCountryLabel}
              otherLabel={copy.phoneOtherLabel || ENQUIRY_FORM_COPY.phoneOtherLabel}
              inputClassName={`${field} h-12`}
              boxClassName="h-12 rounded-xl border border-line bg-surface-raised/70 transition-colors hover:border-brand/60"
              invalidProps={fieldProps("phone")}
            />
            <ErrorSlot className="-mt-1">
              <FieldError id={errorId("phone")} message={errors.phone} />
            </ErrorSlot>
          </div>
          <label className="flex flex-col gap-2">
            <span className={label}>
              {copy.emailLabel}
              <Required />
            </span>
            <input name="email" type="email" required maxLength={191} autoComplete="email" className={`${field} h-12`} {...fieldProps("email")} />
            <ErrorSlot className="-mt-1">
              <FieldError id={errorId("email")} message={errors.email} />
            </ErrorSlot>
          </label>
          <label className="flex flex-col gap-2">
            <span className={label}>{copy.serviceLabel}</span>
            <span className="relative">
              <select name="service" defaultValue="" className={`${field} h-12 appearance-none pr-10`}>
                <option value="">{copy.servicePlaceholder}</option>
                {[...new Set(copy.serviceOptions.map((option) => option.trim()).filter(Boolean))].map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-fg-muted" />
            </span>
            {/* Optional, never shows an error: the empty slot keeps the rows even. */}
            <ErrorSlot className="-mt-1" />
          </label>
          <label className="flex flex-col gap-2 @md:col-span-2">
            <span className={label}>{copy.messageLabel}</span>
            <textarea
              id={messageId}
              name="message"
              rows={4}
              placeholder={copy.messagePlaceholder}
              className={`${field} min-h-[122px] resize-y py-3 leading-6`}
              {...fieldProps("message")}
            />
            {/* The message's own error, or else a server message for the whole form, in the same reserved line. */}
            <ErrorSlot className="-mt-1 flex gap-3">
              {errors.message ? (
                <FieldError id={errorId("message")} message={errors.message} />
              ) : (
                <span role="status" className={error ? "text-[12.5px] font-medium text-danger" : "sr-only"}>
                  {error}
                </span>
              )}
              <CharCount targetId={messageId} max={2000} showFrom={1} />
            </ErrorSlot>
          </label>
          <button
            type="submit"
            aria-disabled={sending}
            aria-busy={sending}
            className="mt-1 inline-flex h-[52px] items-center justify-center gap-2 rounded-full bg-primary text-base font-medium text-white transition hover:brightness-110 aria-disabled:cursor-wait aria-disabled:opacity-70 @md:col-span-2"
          >
            {copy.submitLabel}
            {/* Sending can take a few seconds: show it's working. */}
            {sending ? (
              <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <ArrowRight aria-hidden className="size-4" />
            )}
          </button>
          {alternatives && (
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-medium @md:col-span-2">
              <a href={alternatives.email} className="text-brand underline-offset-4 hover:underline">
                {failed.emailLabel}
              </a>
              <a
                href={alternatives.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand underline-offset-4 hover:underline"
              >
                {failed.whatsappLabel}
              </a>
            </div>
          )}
        </div>
      </form>
      <EnquirySent open={sent.open} onClose={sent.close} copy={copy.sent} />
    </>
  );
}
