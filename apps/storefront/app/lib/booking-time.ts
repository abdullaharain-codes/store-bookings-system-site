/**
 * Business-timezone formatting for bookings (B5-1).
 *
 * The API always stores and accepts UTC instants, while availability returns
 * offset strings in the business timezone (Asia/Karachi in production). Never
 * hard-code the zone: every formatter takes the `timezone` returned by the
 * availability endpoint, and the wizard persists it while the user moves
 * between steps.
 */

const DATE_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
};

function formatInZone(
  value: string | Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("en-PK", {
    ...options,
    timeZone,
  }).format(typeof value === "string" ? new Date(value) : value);
}

function formatTime(value: string, timeZone: string): string {
  return formatInZone(value, timeZone, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .replace(/\s(am|pm)$/i, (_match, meridiem: string) => ` ${meridiem.toUpperCase()}`);
}

/** "Fri, 15 Jan 2027" for either a YYYY-MM-DD or a full ISO string. */
export function formatDateLabel(dateOrIso: string, timeZone: string): string {
  const value = /^\d{4}-\d{2}-\d{2}$/.test(dateOrIso)
    ? new Date(`${dateOrIso}T12:00:00.000Z`)
    : new Date(dateOrIso);
  return formatInZone(value, timeZone, DATE_FORMAT_OPTIONS);
}

/** "Fri, 15 Jan 2027, 9:00 AM - 10:00 AM" in the supplied business zone. */
export function formatSlotRange(
  startIso: string,
  endIso: string,
  timeZone: string,
): string {
  const startDate = dateInputFromSlot(startIso, timeZone);
  const endDate = dateInputFromSlot(endIso, timeZone);
  const startTime = formatTime(startIso, timeZone);
  const endTime = formatTime(endIso, timeZone);

  if (startDate === endDate) {
    return `${formatDateLabel(startDate, timeZone)}, ${startTime} - ${endTime}`;
  }

  return `${formatDateLabel(startDate, timeZone)}, ${startTime} - ${formatDateLabel(
    endDate,
    timeZone,
  )}, ${endTime}`;
}

/** The YYYY-MM-DD calendar date of an instant in the business zone. */
export function dateInputFromSlot(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** Today's YYYY-MM-DD in the business zone (the date input's `min`). */
export function todayDateInput(timeZone: string): string {
  return dateInputFromSlot(new Date().toISOString(), timeZone);
}

/**
 * Serialize the availability window as a UTC instant. The server normalizes
 * either offset or Z strings, but the wire contract stays UTC (AGENTS §11).
 */
export function toUtcSlot(iso: string): string {
  return new Date(iso).toISOString();
}
