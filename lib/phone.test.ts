import { describe, expect, it } from "vitest";
import { PHONE_COUNTRIES, checkPhone, normalizePhone, validatePhone } from "./phone";

describe("validatePhone — BUG-04: visitors from abroad", () => {
  it.each([
    ["+44 7911 123456", undefined],
    ["+1 415 555 2671", undefined],
    ["+971 50 123 4567", undefined],
    ["+44 7911 123456", "IN"], // the typed code wins over the drop-down
    ["7911 123456", "GB"],
    ["07911 123456", "GB"],
    ["415-555-2671", "US"],
    ["50 123 4567", "AE"],
    ["8123 4567", "SG"],
    ["+49 1512 3456789", "OTHER"],
    ["4915123456789", "OTHER"],
  ])("should accept %j (country %j)", (input, country) => {
    expect(validatePhone(input, country)).toBeNull();
  });

  it.each([
    ["7911 1234", "GB", "United Kingdom numbers have 9–10 digits."],
    ["7911 12345", "GB", "Check the number for United Kingdom."],
    ["123 456 7890", "US", "Check the number for United States."],
    ["40 123 4567", "AE", "Check the number for United Arab Emirates."],
    ["98765", "IN", "Must be 10 digits."],
    ["4876543210", "IN", "Must start with 5, 6, 7, 8 or 9."],
    ["12345", "OTHER", "Add the country code, e.g. +49 1512 3456789."],
    ["", "GB", "Phone number is required."],
    ["79x1 123456", "GB", "Use digits only."],
  ])("should reject %j for %j", (input, country, message) => {
    expect(validatePhone(input, country)).toBe(message);
  });

  it("should keep the Indian rules when no country is sent (older pages, the admin)", () => {
    expect(validatePhone("98765 43210")).toBeNull();
    expect(validatePhone("91 98765 43210")).toBeNull();
    expect(validatePhone("9198765432")).toBeNull(); // a genuine number starting 91 is not stripped
    expect(validatePhone("79111")).toBe("Must be 10 digits.");
  });

  it("should keep Canada when it is chosen for a +1 number", () => {
    expect(checkPhone("+1 416 555 0123", "CA").country?.iso).toBe("CA");
    expect(checkPhone("+1 416 555 0123").country?.iso).toBe("US");
  });

  it("should accept every country's own example", () => {
    for (const c of PHONE_COUNTRIES) expect(validatePhone(c.example, c.iso), c.name).toBeNull();
  });
});

describe("normalizePhone", () => {
  it.each([
    ["98765 43210", "IN", "+91 9876543210"],
    ["+91-98765-43210", undefined, "+91 9876543210"],
    ["07911 123456", "GB", "+44 7911123456"],
    ["+971 50 123 4567", "IN", "+971 501234567"],
    ["+49 1512 3456789", "OTHER", "+49 15123456789"], // +49 is listed (Germany)
    ["+55 11 91234 5678", "OTHER", "+5511912345678"],
  ])("should store %j (%j) as %j", (input, country, expected) => {
    expect(normalizePhone(input, country)).toBe(expected);
  });

  it("should return null for an invalid number", () => {
    expect(normalizePhone("12345", "IN")).toBeNull();
  });
});
