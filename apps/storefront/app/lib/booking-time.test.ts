import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dateInputFromSlot,
  formatDateLabel,
  formatSlotRange,
  todayDateInput,
  toUtcSlot,
} from "./booking-time";

const KARACHI = "Asia/Karachi";

describe("booking time formatting", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats a business-timezone slot range with a 12-hour clock", () => {
    expect(
      formatSlotRange(
        "2027-01-15T09:00:00+05:00",
        "2027-01-15T10:00:00+05:00",
        KARACHI,
      ),
    ).toBe("Fri, 15 Jan 2027, 9:00 AM - 10:00 AM");
  });

  it("formats a date-only label in the business timezone", () => {
    expect(formatDateLabel("2027-01-15", KARACHI)).toBe("Fri, 15 Jan 2027");
  });

  it("converts an availability offset string to a UTC payload string", () => {
    expect(toUtcSlot("2027-01-15T09:00:00+05:00")).toBe(
      "2027-01-15T04:00:00.000Z",
    );
    expect(toUtcSlot("2027-01-15T04:00:00.000Z")).toBe(
      "2027-01-15T04:00:00.000Z",
    );
  });

  it("derives the business-local YYYY-MM-DD from a UTC slot", () => {
    expect(dateInputFromSlot("2027-01-15T20:30:00.000Z", KARACHI)).toBe(
      "2027-01-16",
    );
  });

  it("derives today in the business timezone, not the machine timezone", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-15T20:00:00.000Z"));

    expect(todayDateInput(KARACHI)).toBe("2027-01-16");
  });
});
