"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, CircleAlert, LoaderCircle } from "lucide-react";
import { Glyph, type ContactGlyphName } from "@/components/contact/icons";
import { sendEnquiry } from "@/app/actions/enquiry";
import { settleEnquiry } from "@/lib/enquiryOutcome";
import { CONTACT_FORM_COPY, FAILED_COPY, type ContactFormCopy } from "@/data/forms";
import { SITE as BUNDLED_SITE, WHATSAPP_URL as BUNDLED_WHATSAPP_URL } from "@/lib/site";
import { trackWhatsAppClick } from "@/lib/whatsappTracking";
import { setLeadPage } from "@/lib/leadPage";
import { useDismiss } from "@/hooks/useDismiss";
import { cx } from "@/lib/cx";
import { mailtoHref } from "@/lib/utils";
import EnquirySent, { useEnquirySent } from "@/components/ui/EnquirySent";
import { Honeypot } from "@/components/ui/Honeypot";
import { ErrorSlot, FieldError, INVALID_FIELD, useFieldErrors } from "@/components/ui/FieldError";
import { focusFirstError, validateContactEnquiry, type FieldErrors } from "@/lib/formValidation";
import { normalizePhone } from "@/lib/phone";
import PhoneInput from "@/components/ui/PhoneInput";
import CharCount from "@/components/ui/CharCount";

const LABEL = "text-[13px] font-medium text-fg";
/** Service option: a row in the "What do you need?" drop-down. */
const CHIP =
  "relative flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-sm leading-tight font-medium text-fg transition-colors duration-200 hover:bg-surface-raised has-checked:bg-surface-raised has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-brand";
const CHECKBOX =
  "flex size-4 shrink-0 items-center justify-center rounded-[5px] border border-line text-white transition-colors duration-200 peer-checked:border-brand peer-checked:bg-brand [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100";
const FIELD =
  "w-full rounded-[14px] border border-line bg-surface pr-4 pl-[42px] text-base text-fg transition-colors sm:text-sm duration-200 placeholder:text-fg-subtle hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/30 focus:outline-none " +
  INVALID_FIELD;
/** FIELD without the room for an icon (the phone box has the country code in front instead). */
const FIELD_PLAIN = FIELD.replace("pl-[42px]", "pl-4");

/** Text boxes: a little shorter on phones. */
const FIELD_HEIGHT = "h-[50px] max-sm:h-12";
/** Label above its box: closer together on phones. */
const STACK = "flex flex-col gap-2.5 max-sm:gap-1.5";
/** Error line under a box. Phones reserve no space for it: it takes room only while there is a message. */
const SLOT = "-mt-1.5 max-sm:mt-0 max-sm:min-h-0 max-sm:empty:hidden";

function Required() {
  return (
    <span aria-hidden className="text-brand">
      {" "}
      *
    </span>
  );
}

type FieldProps = {
  name: string;
  label: string;
  icon: ContactGlyphName;
  placeholder: string;
  type?: string;
  autoComplete?: string;
  defaultValue?: string;
  maxLength?: number;
  /** Character limit shown as a counter instead of maxLength, so pasted text is never cut off silently. */
  maxChars?: number;
  id?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  onInput?: React.FormEventHandler<HTMLInputElement>;
  error?: string;
  errorId: string;
};

function Field({
  name,
  label,
  icon,
  placeholder,
  type = "text",
  autoComplete,
  defaultValue,
  maxLength,
  maxChars,
  id,
  inputMode,
  onInput,
  error,
  errorId,
}: FieldProps) {
  return (
    <label className={STACK}>
      <span className={LABEL}>
        {label}
        <Required />
      </span>
      <span className="relative">
        <Glyph name={icon} className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
        <input
          id={id}
          name={name}
          type={type}
          required
          autoComplete={autoComplete}
          placeholder={placeholder}
          defaultValue={defaultValue}
          maxLength={maxLength}
          inputMode={inputMode}
          onInput={onInput}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cx(FIELD, FIELD_HEIGHT)}
        />
      </span>
      <ErrorSlot className={cx(SLOT, "flex gap-3")}>
        <FieldError id={errorId} message={error} />
        {maxChars && id && <CharCount targetId={id} max={maxChars} showFrom={Math.floor(maxChars * 0.8)} />}
      </ErrorSlot>
    </label>
  );
}

/** Reads the form into the fields shared by the email and WhatsApp summaries. */
function readEnquiry(form: HTMLFormElement, OTHER: string, copy: ContactFormCopy) {
  const data = new FormData(form);
  const value = (key: string) => String(data.get(key) ?? "").trim();
  const picked = data.getAll("service").map((entry) => String(entry));
  const other = value("otherService");
  return {
    services: picked.map((name) => (name === OTHER && other ? `${copy.summary.otherPrefix}: ${other}` : name)),
    name: value("name"),
    company: value("company"),
    phone: normalizePhone(value("phone"), value("phoneCountry")) ?? value("phone").replace(/\s+/g, " "),
    email: value("email"),
    city: value("city"),
    timeframe: value("timeframe"),
    message: value("message"),
  };
}

/** Plain-text summary for the email fallback. */
function summarise(form: HTMLFormElement, OTHER: string, copy: ContactFormCopy) {
  const e = readEnquiry(form, OTHER, copy);
  const { summary } = copy;
  const service = e.services.join(", ");
  const lines = [
    `${e.services.length > 1 ? summary.servicesLabel : summary.serviceLabel}: ${service}`,
    `${copy.nameLabel}: ${e.name}`,
    `${copy.companyLabel}: ${e.company}`,
    `${copy.phoneLabel}: ${e.phone}`,
    `${copy.emailLabel}: ${e.email}`,
    `${copy.cityLabel}: ${e.city}`,
    `${summary.startLabel}: ${e.timeframe}`,
  ];
  if (e.message) lines.push("", e.message);
  return { service, body: lines.join("\n") };
}

/**
 * WhatsApp-formatted summary: *bold* section headings, one service per bullet, one field per line, so the lead reads
 * the same way every time. Formatting markers typed by the visitor are neutralised so they can't break the layout.
 */
function summariseForWhatsApp(form: HTMLFormElement, OTHER: string, copy: ContactFormCopy) {
  const e = readEnquiry(form, OTHER, copy);
  const { summary } = copy;
  const clean = (text: string) => text.replace(/[*_~`]/g, (char) => `${char}​`);
  /** `raw` skips cleaning for values the team copies out (email, phone), so they paste back exactly as typed. */
  const row = (label: string, text: string, raw = false) => `${label}: ${(raw ? text : clean(text)) || "—"}`;
  const sections = [
    `*${summary.whatsappTitle}*\n_${summary.whatsappSubtitle}_`,
    [`*${summary.whatsappServicesHeading}*`, ...e.services.map((service) => `• ${clean(service)}`)].join("\n"),
    [
      `*${summary.whatsappContactHeading}*`,
      row(copy.nameLabel, e.name),
      row(copy.companyLabel, e.company),
      row(copy.phoneLabel, e.phone, true),
      row(copy.emailLabel, e.email, true),
      row(summary.whatsappLocationLabel, e.city),
    ].join("\n"),
    [`*${summary.whatsappTimelineHeading}*`, row(summary.startLabel, e.timeframe)].join("\n"),
  ];
  if (e.message) sections.push(`*${summary.whatsappDetailsHeading}*\n${clean(e.message)}`);
  return sections.join("\n\n");
}

type ContactFormProps = {
  SITE?: { email: string };
  WHATSAPP_URL?: string;
  /**
   * Everything the form says: labels, service and timeframe choices, messages and the "Enquiry sent" pop-up.
   * Each place keeps its own copy (admin: Contact → Enquiry form; Site & menus → "Start a project" pop-up).
   */
  copy?: ContactFormCopy;
  /**
   * Where this copy of the form sits. The "Start a project" pop-up reuses this form on every page, so it sends
   * `origin=popup` and the admin files those leads as the pop-up's, not the Contact page's.
   */
  origin?: "contact" | "popup";
};

/**
 * Enquiry form. Sending saves the enquiry in Tech-Vedha-Admin (Leads) through a Server Action. "Enquiry sent" is shown
 * ONLY when the action answers ok: true; any other outcome (offline, error, timeout, ok: false) shows an error, keeps
 * the visitor's details, and offers email (details filled in, to SITE.email) and WhatsApp instead. "Prefer WhatsApp?"
 * opens WhatsApp with the same details (and also saves the lead, marked "via WhatsApp"). Every field is checked first (lib/formValidation.ts), with the message
 * shown under the field.
 */
export default function ContactForm({
  SITE = BUNDLED_SITE,
  WHATSAPP_URL = BUNDLED_WHATSAPP_URL,
  copy = CONTACT_FORM_COPY,
  origin = "contact",
}: ContactFormProps) {
  /** The "something else" option; its text box opens when it is ticked. */
  const otherLabel = copy.otherServiceLabel;
  const OTHER = useMemo(() => otherLabel.trim() || CONTACT_FORM_COPY.otherServiceLabel, [otherLabel]);
  const formRef = useRef<HTMLFormElement>(null);
  /** WhatsApp message whose lead is already saved: the same details sent again don't make a duplicate lead. */
  const savedOnWhatsApp = useRef("");
  /** Unique ids: the form can appear twice on a page (inline on /contact and in the "Start a project" popup). */
  const uid = useId();
  const titleId = `${uid}-enquiry-title`;
  const otherId = `${uid}-other-service`;
  const nameId = `${uid}-name`;
  const phoneId = `${uid}-phone`;
  const messageId = `${uid}-message`;
  /** Form-level message, shown in place of the reassurance note so the form never changes height. */
  const [status, setStatusState] = useState({ text: "", error: false });
  const setStatus = (text: string, error = false) => setStatusState({ text, error });
  const [sending, setSending] = useState(false);
  /** Set when the enquiry could not be saved: a mailto link with the visitor's details filled in. */
  const [emailFallback, setEmailFallback] = useState("");
  const failed = copy.failed ?? FAILED_COPY;
  const [selected, setSelected] = useState<string[]>([]);
  /** Whether the services drop-down is open. */
  const [servicesOpen, setServicesOpen] = useState(false);
  const servicesId = `${uid}-services`;
  const servicesRef = useRef<HTMLDivElement>(null);
  const servicesButtonRef = useRef<HTMLButtonElement>(null);
  const closeServices = useCallback(() => setServicesOpen(false), []);
  useDismiss(servicesRef, servicesOpen, closeServices);
  // Opened near the bottom of the screen: bring the whole list into view.
  useEffect(() => {
    if (servicesOpen) document.getElementById(servicesId)?.scrollIntoView({ block: "nearest" });
  }, [servicesOpen, servicesId]);
  const otherOpen = selected.includes(OTHER);
  const messages = copy.validation;
  const validate = useCallback((data: FormData) => validateContactEnquiry(data, OTHER, messages), [OTHER, messages]);
  const { errors, validateForm, formHandlers, fieldProps, errorId, clear, show } = useFieldErrors(validate);
  const sent = useEnquirySent(
    useCallback(() => {
      setSelected([]);
      setServicesOpen(false);
      setStatusState({ text: "", error: false });
      setEmailFallback("");
      clear();
    }, [clear]),
  );


  const toggle = (name: string, checked: boolean) =>
    setSelected((current) => (checked ? [...current, name] : current.filter((entry) => entry !== name)));

  /** Focuses the first wrong field. The service boxes sit in a closed drop-down: focus its button instead. */
  const focusError = (form: HTMLFormElement, invalid: FieldErrors) => {
    if (Object.keys(invalid)[0] === "service") servicesButtonRef.current?.focus();
    else focusFirstError(form, invalid);
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (sending) return;
    const invalid = validateForm(form);
    if (Object.keys(invalid).length) {
      setStatus(copy.status.fixFields, true);
      focusError(form, invalid);
      return;
    }
    setSending(true);
    setEmailFallback("");
    setStatus(copy.status.sending);
    const data = new FormData(form);
    // Tells the admin which form and which page the lead came from (Leads → Source / Page).
    data.set("origin", origin);
    setLeadPage(data);
    // Saved only on ok: true; offline, errors and timeouts come back as not saved (lib/enquiryOutcome.ts).
    const result = await settleEnquiry(sendEnquiry("contact", data));
    setSending(false);
    if (result.ok === true) {
      setStatus(copy.status.sent);
      sent.show(form);
      return;
    }
    if (!result.fallback) {
      if (result.fieldErrors && Object.keys(result.fieldErrors).length) {
        show(result.fieldErrors);
        focusError(form, result.fieldErrors);
      }
      setStatus(result.message || copy.status.error, true);
      return;
    }
    // Not saved: keep the form as it is and offer other ways to reach us (the WhatsApp button is right above).
    const { service, body } = summarise(form, OTHER, copy);
    setEmailFallback(mailtoHref(SITE.email, `${copy.summary.emailSubject} — ${service}`, body));
    setStatus(failed.message, true);
  };

  const sendOnWhatsApp = async () => {
    const form = formRef.current;
    // Not while the same enquiry is being sent to us (it would arrive twice).
    if (!form || sending) return;
    const invalid = validateForm(form);
    if (Object.keys(invalid).length) {
      setStatus(copy.status.fixFields, true);
      focusError(form, invalid);
      return;
    }
    const text = summariseForWhatsApp(form, OTHER, copy);
    // Opened first, straight from the click: after an await, browsers treat window.open as an unrequested pop-up
    // and block it (most phones). The lead is saved right after.
    window.open(`${WHATSAPP_URL}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    trackWhatsAppClick(`Enquiry form — ${copy.whatsappLabel}`);
    setEmailFallback("");
    // The enquiry continues in WhatsApp, so the form says WhatsApp is open, never "Enquiry sent" (CF-07), and keeps
    // the details in case the visitor wants to send them again.
    setStatus(copy.status.whatsappOpened);
    // Pressing the button again with the same details reopens WhatsApp without saving a second lead.
    if (savedOnWhatsApp.current === text) return;
    // Saved in Tech-Vedha-Admin → Leads as "… (via WhatsApp)", in case the visitor never presses send in WhatsApp.
    const data = new FormData(form);
    data.set("origin", origin);
    setLeadPage(data);
    data.set("via", "whatsapp");
    setSending(true);
    const result = await settleEnquiry(sendEnquiry("contact", data));
    setSending(false);
    if (result.ok === true) savedOnWhatsApp.current = text;
  };

  return (
    <>
      <form ref={formRef} onSubmit={onSubmit} {...formHandlers} aria-labelledby={titleId} className="@container flex flex-col gap-5 max-sm:gap-3.5">
        <Honeypot />
        <div className="flex flex-col gap-1.5">
          <h2 id={titleId} className="font-display text-[28px] leading-tight tracking-[-0.01em] text-fg sm:text-[30px]">
            {copy.title}
          </h2>
          {copy.requiredNote.trim() && <p className="text-[13px] text-fg-subtle max-sm:sr-only">{copy.requiredNote}</p>}
        </div>

        <fieldset className="-mb-3 flex flex-col gap-2.5 max-sm:mb-0 max-sm:gap-1.5" {...fieldProps("service")}>
          <legend className={cx(LABEL, "mb-2.5 max-sm:mb-1.5")}>
            {copy.servicesLabel}
            <Required />
          </legend>
          <div className="flex flex-col gap-2">
            {/* The list floats over the fields below, so opening it never changes the form's height. */}
            <div
              ref={servicesRef}
              className="relative z-20"
              onBlur={(event) => {
                // Tabbing out, or ticking "Others" (its text box takes focus), closes the list.
                const next = event.relatedTarget;
                // Only another field counts: clicking a label first focuses the pop-up's scroll area, outside the form.
                if (next && formRef.current?.contains(next) && !event.currentTarget.contains(next)) closeServices();
              }}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || !servicesOpen) return;
                // Closes only the list, not the pop-up around the form.
                event.preventDefault();
                closeServices();
                servicesButtonRef.current?.focus();
              }}
            >
              <button
                ref={servicesButtonRef}
                type="button"
                aria-expanded={servicesOpen}
                aria-controls={servicesId}
                onClick={() => setServicesOpen((open) => !open)}
                className={cx(
                  "flex w-full cursor-pointer items-center gap-2 rounded-[14px] border bg-surface px-4 text-left text-base transition-colors duration-200 hover:border-brand/60 sm:text-sm focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none",
                  FIELD_HEIGHT,
                  errors.service ? "border-danger" : "border-line",
                  selected.length ? "text-fg" : "text-fg-subtle",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{selected[0] ?? (copy.servicesPlaceholder || CONTACT_FORM_COPY.servicesPlaceholder)}</span>
                {selected.length > 1 && (
                  <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-white">
                    +{selected.length - 1}
                  </span>
                )}
                <ChevronDown
                  aria-hidden
                  className={cx("size-4 shrink-0 text-fg-subtle transition-transform duration-250 motion-reduce:transition-none", servicesOpen && "rotate-180")}
                />
              </button>
              <div
                id={servicesId}
                className={cx(
                  "absolute inset-x-0 top-full mt-2 scroll-mb-4 grid max-h-[min(20rem,60dvh)] origin-top gap-0.5 overflow-y-auto overscroll-contain rounded-[14px] border border-line bg-surface p-1.5 shadow-[0_24px_48px_-16px_rgb(3_10_23/0.35)] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none @md:grid-cols-2 @md:gap-1",
                  // Closing also fades `visibility` (hidden at the end), so a closed list can't be tabbed into.
                  servicesOpen
                    ? "visible translate-y-0 scale-100 opacity-100 transition-[opacity,translate,scale]"
                    : "pointer-events-none invisible -translate-y-2 scale-[0.98] opacity-0 transition-[opacity,translate,scale,visibility]",
                )}
              >
                {[...new Set([...copy.serviceOptions.map((option) => option.trim()).filter(Boolean), OTHER])].map((name) => (
                  <label key={name} className={CHIP}>
                    <input
                      type="checkbox"
                      name="service"
                      value={name}
                      checked={selected.includes(name)}
                      onChange={(event) => toggle(name, event.target.checked)}
                      // aria-expanded isn't valid on a checkbox; point at the field only while it exists.
                      aria-controls={name === OTHER && otherOpen ? otherId : undefined}
                      className="peer sr-only"
                    />
                    <span aria-hidden className={CHECKBOX}>
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                    {name}
                  </label>
                ))}
              </div>
            </div>
            {otherOpen && (
              <input
                id={otherId}
                name="otherService"
                required
                autoFocus
                maxLength={200}
                aria-label={copy.otherServicePlaceholder || OTHER}
                {...fieldProps("otherService")}
                placeholder={copy.otherServicePlaceholder}
                className={cx(FIELD_PLAIN, FIELD_HEIGHT)}
              />
            )}
          </div>
          <ErrorSlot className={SLOT}>
            <FieldError id={errorId("service")} message={errors.service} />
            <FieldError id={errorId("otherService")} message={errors.otherService} />
          </ErrorSlot>
        </fieldset>

        {/* Two-up only when the form itself is wide enough (not by screen width: the form sits in a column). */}
        <div className="-mb-3 grid gap-x-[18px] gap-y-2 max-sm:mb-0 max-sm:gap-y-3.5 @md:grid-cols-2">
          <Field
            name="name"
            label={copy.nameLabel}
            icon="user"
            placeholder={copy.namePlaceholder}
            autoComplete="name"
            id={nameId}
            maxChars={100}
            error={errors.name}
            errorId={errorId("name")}
          />
          <Field
            name="company"
            label={copy.companyLabel}
            icon="building"
            placeholder={copy.companyPlaceholder}
            autoComplete="organization"
            maxLength={150}
            error={errors.company}
            errorId={errorId("company")}
          />
          {/* A div, not a <label>: the label would hand clicks to the country drop-down instead of the number box. */}
          <div className={STACK}>
            <label htmlFor={phoneId} className={LABEL}>
              {copy.phoneLabel}
              <Required />
            </label>
            <PhoneInput
              id={phoneId}
              countryLabel={copy.phoneCountryLabel || CONTACT_FORM_COPY.phoneCountryLabel}
              otherLabel={copy.phoneOtherLabel || CONTACT_FORM_COPY.phoneOtherLabel}
              inputClassName={cx(FIELD_PLAIN, FIELD_HEIGHT)}
              boxClassName={cx(FIELD_HEIGHT, "rounded-[14px] border border-line bg-surface transition-colors duration-200 hover:border-brand/60")}
              invalidProps={fieldProps("phone")}
            />
            <ErrorSlot className={SLOT}>
              <FieldError id={errorId("phone")} message={errors.phone} />
            </ErrorSlot>
          </div>
          <Field
            name="email"
            label={copy.emailLabel}
            icon="mail"
            placeholder={copy.emailPlaceholder}
            type="email"
            autoComplete="email"
            maxLength={191}
            error={errors.email}
            errorId={errorId("email")}
          />
          <Field
            name="city"
            label={copy.cityLabel}
            icon="pin"
            placeholder={copy.cityPlaceholder}
            autoComplete="address-level2"
            maxLength={150}
            error={errors.city}
            errorId={errorId("city")}
          />
          <label className={STACK}>
            <span className={LABEL}>
              {copy.timeframeLabel}
              <Required />
            </span>
            <span className="relative">
              <Glyph name="calendar" className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" />
              <select
                name="timeframe"
                required
                defaultValue=""
                className={cx(FIELD, FIELD_HEIGHT, "appearance-none pr-10 invalid:text-fg-subtle")}
                {...fieldProps("timeframe")}
              >
                <option value="" disabled>
                  {copy.timeframePlaceholder}
                </option>
                {[...new Set(copy.timeframes.map((timeframe) => timeframe.trim()).filter(Boolean))].map((timeframe) => (
                  <option key={timeframe} value={timeframe}>
                    {timeframe}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-fg-subtle" />
            </span>
            <ErrorSlot className={SLOT}>
              <FieldError id={errorId("timeframe")} message={errors.timeframe} />
            </ErrorSlot>
          </label>
        </div>

        <label className={STACK}>
          <span className={LABEL}>{copy.messageLabel}</span>
          <span className="relative">
            <Glyph name="file" className="pointer-events-none absolute top-[15px] left-4 size-4 text-fg-subtle" />
            <textarea
              id={messageId}
              name="message"
              rows={3}
              placeholder={copy.messagePlaceholder}
              className={cx(FIELD, "block min-h-24 resize-y max-sm:field-sizing-content max-sm:max-h-48 max-sm:min-h-12 max-sm:resize-none pt-[13px] pb-3 leading-6")}
              {...fieldProps("message")}
            />
          </span>
          <ErrorSlot className={cx(SLOT, "flex gap-3")}>
            <FieldError id={errorId("message")} message={errors.message} />
            <CharCount targetId={messageId} max={2000} showFrom={1} />
          </ErrorSlot>
        </label>

        <div className="flex flex-col gap-3 max-sm:@max-lg:flex-row @max-lg:mt-1 @lg:flex-row @lg:flex-wrap @lg:items-center @lg:justify-between @lg:gap-4">
          <button
            type="submit"
            aria-disabled={sending}
            aria-busy={sending}
            className="inline-flex h-12 items-center justify-center gap-2.5 max-sm:@max-lg:flex-1 rounded-full bg-primary px-6 text-[15px] font-medium text-white shadow-[0_8px_24px_-12px_var(--glow)] transition duration-200 hover:brightness-110 aria-disabled:cursor-wait aria-disabled:opacity-70"
          >
            {copy.submitLabel}
            {sending ? (
              <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Glyph name="arrow" className="size-4" />
            )}
          </button>
          <button
            type="button"
            onClick={sendOnWhatsApp}
            className="inline-flex items-center gap-2 text-sm font-medium text-fg transition-colors duration-200 hover:text-brand @max-lg:h-12 max-sm:@max-lg:w-12 max-sm:@max-lg:shrink-0 @max-lg:justify-center @max-lg:rounded-full @max-lg:border @max-lg:border-line @max-lg:bg-surface @max-lg:text-[15px] @max-lg:hover:border-brand"
          >
            <Glyph name="chat" className="size-4 max-sm:@max-lg:size-5 @max-lg:text-[#25d366]" />
            <span className="max-sm:@max-lg:sr-only @lg:hidden">{copy.whatsappShortLabel || copy.whatsappLabel}</span>
            <span className="@max-lg:hidden">{copy.whatsappLabel}</span>
          </button>
        </div>

        {/* Status messages replace the note in place. Both share one grid cell (the hidden one keeps its space), so the
            box is always as tall as the longer of the two and the form never jumps. */}
        <div className="flex items-start gap-2.5 rounded-xl bg-surface-raised px-4 py-3 text-[13px] leading-[1.5] @lg:items-center">
          {status.error ? (
            <CircleAlert aria-hidden strokeWidth={1.75} className="mt-px size-4 shrink-0 text-danger @lg:mt-0" />
          ) : (
            <Glyph name="shield" className="mt-px size-4 shrink-0 text-brand @lg:mt-0" />
          )}
          <div className="grid min-w-0 flex-1">
            <p className={cx("[grid-area:1/1] text-fg-muted", status.text && "invisible")}>
              {copy.note}
            </p>
            <p role="status" className={cx("[grid-area:1/1]", status.error ? "text-danger" : "text-fg")}>
              {status.text}
            </p>
            {emailFallback && (
              <a href={emailFallback} className="mt-1 font-medium text-brand underline-offset-4 hover:underline">
                {failed.emailLabel}
              </a>
            )}
          </div>
        </div>
      </form>
      <EnquirySent open={sent.open} onClose={sent.close} copy={copy.sent} />
    </>
  );
}
