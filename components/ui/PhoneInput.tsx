"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  DEFAULT_PHONE_COUNTRY,
  OTHER_PHONE_COUNTRY,
  OTHER_PHONE_EXAMPLE,
  PHONE_COUNTRIES,
  checkPhone,
  cleanPhoneInput,
  findPhoneCountry,
} from "@/lib/phone";
import { cx } from "@/lib/cx";

/**
 * Phone / WhatsApp box with a country-code drop-down in front of it, for visitors in India and abroad.
 * Sends `phoneCountry` (ISO code, or "OTHER") and `phone` (the number as typed); lib/phone.ts checks the number
 * against the chosen country. The drop-down is a native <select> laid over a short "+91" label, so it stays narrow
 * while the open list shows full country names. A number typed or autofilled with "+<code>" switches the drop-down
 * to that country when the box is left.
 */
export default function PhoneInput({
  countryLabel,
  otherLabel,
  inputClassName,
  boxClassName,
  invalidProps,
  id,
}: {
  /** Screen-reader name of the drop-down. */
  countryLabel: string;
  /** The "any other country" choice. */
  otherLabel: string;
  /** Classes for the number box (the form's field style). */
  inputClassName?: string;
  /** Classes for the country box (the form's field style, without icon padding). */
  boxClassName?: string;
  /** aria-invalid / aria-describedby from the form's error state. */
  invalidProps?: Record<string, unknown>;
  id?: string;
}) {
  const [country, setCountry] = useState(DEFAULT_PHONE_COUNTRY);
  const picked = findPhoneCountry(country);

  /** "+44 7911 123456" in the box: pick United Kingdom and keep just the number. */
  const adoptTypedCode = (input: HTMLInputElement) => {
    if (!input.value.trim().startsWith("+")) return;
    const check = checkPhone(input.value, country);
    if (check.problem || !check.country) return;
    setCountry(check.country.iso);
    // Also set the <select> right away: the form re-checks the field in this same blur, before React re-renders.
    const select = input.form?.elements.namedItem("phoneCountry");
    if (select instanceof HTMLSelectElement) select.value = check.country.iso;
    input.value = check.e164!.slice(check.country.dial.length);
  };

  return (
    <span className="flex gap-2">
      <span
        className={cx(
          "relative flex shrink-0 items-center gap-1.5 pr-3 pl-3.5 has-focus-visible:border-brand has-focus-visible:ring-2 has-focus-visible:ring-brand/30",
          boxClassName,
        )}
      >
        <span aria-hidden className="text-sm font-medium tabular-nums text-fg">
          {picked ? `+${picked.dial}` : "+…"}
        </span>
        <ChevronDown aria-hidden className="size-3.5 text-fg-subtle" />
        <select
          name="phoneCountry"
          aria-label={countryLabel}
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
        >
          {PHONE_COUNTRIES.map((c) => (
            <option key={c.iso} value={c.iso}>
              {c.name} (+{c.dial})
            </option>
          ))}
          <option value={OTHER_PHONE_COUNTRY}>{otherLabel}</option>
        </select>
      </span>
      <input
        id={id}
        name="phone"
        type="tel"
        inputMode="tel"
        required
        maxLength={20}
        autoComplete="tel"
        placeholder={picked ? picked.example : OTHER_PHONE_EXAMPLE}
        onInput={(e) => {
          const clean = cleanPhoneInput(e.currentTarget.value);
          if (clean !== e.currentTarget.value) e.currentTarget.value = clean;
        }}
        onBlur={(e) => adoptTypedCode(e.currentTarget)}
        className={cx("min-w-0 flex-1", inputClassName)}
        {...invalidProps}
      />
    </span>
  );
}
