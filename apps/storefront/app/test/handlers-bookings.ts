import { http, HttpResponse } from "msw";
import {
  DEVICE_TYPES,
  ISSUE_TYPES,
  type Booking,
  type BookingStatus,
  type DeviceType,
  type Gender,
  type IssueType,
} from "@ecommerce/api-client";
import { API_URL, callCounts, session } from "./handlers";
import { getAddressesSource } from "./handlers-addresses";

/**
 * Single source of truth for booking MSW handlers (availability, create, list,
 * detail, cancel, reschedule and serviceable areas). Mirrors the real server
 * contract (BE8a-2/BE8b/BE7, re-read in B5-1):
 * - GET  /serviceable-areas -> 200 { cities, restricted } (PUBLIC)
 * - GET  /services/{slug}/availability?date=YYYY-MM-DD[&mode=nearest]
 *        -> 200 { service, date, timezone, slots, nearest_slot? }
 *        slots are business-timezone offset strings (+05:00, Asia/Karachi),
 *        09:00-18:00 with 60 min duration and 15 min buffer (Mon-Sat style).
 * - POST /bookings -> 201 { booking } (service loaded; create omits the four
 *        nullable columns the real API omits on create)
 * - GET  /bookings -> 200 { bookings: full Laravel paginator }
 * - GET  /bookings/{id} -> 200 { booking } (service loaded, full shape)
 * - POST /bookings/{id}/cancel -> 200 { booking }
 * - POST /bookings/{id}/reschedule -> 201 { booking } (new row)
 * - Ownership/unknown booking or address -> 404 { message: "Not Found" }
 * - Validation -> 422 { message, errors } (StoreBookingRequest rules)
 * - Domain prereqs -> 422 message-only (gender / map_link / serviceable city)
 * - Real overlap conflict -> 422 slot unavailable
 * - Cancel already cancelled -> 422 "This booking has already been cancelled."
 * - Cutoff rejection is flag-driven (setBookingCancelCutoffError) because real
 *   cutoff depends on current time vs slot start and business settings; tests
 *   need deterministic control without time mocking.
 *
 * The default serviceable list is the two cities in the address fixtures so a
 * test can exercise both allowed and blocked addresses without setup. The real
 * seeded default is ["Karachi"]; tests that need it set it explicitly.
 */

interface AvailabilityService {
  id: number;
  slug: string;
  duration_minutes: number;
}

interface BookingServiceFull {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  price_min: string;
  price_max: string;
  duration_minutes: number;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

const defaultAvailabilityService: AvailabilityService = {
  id: 1,
  slug: "ac-repair",
  duration_minutes: 60,
};

const defaultBookingService: BookingServiceFull = {
  id: 1,
  name: "AC Repair",
  slug: "ac-repair",
  description: "Cooling repair service.",
  price_min: "1500.00",
  price_max: "3500.00",
  duration_minutes: 60,
  is_published: true,
  created_at: "2026-11-23T10:00:00.000000Z",
  updated_at: "2026-11-23T10:00:00.000000Z",
};

let availabilityService: AvailabilityService = { ...defaultAvailabilityService };
let bookingService: BookingServiceFull = { ...defaultBookingService };

interface StoredBooking extends Booking {
  user_id: number;
}

let bookings: StoredBooking[] = [];
let nextBookingId = 100;
let forceConflict = false;
let forceCancelCutoff = false;
let bookingUserGender: Gender | null = "male";
let serviceableCities: string[] = ["Lahore", "Karachi"];
let lastBookingCreateBody: Record<string, unknown> | null = null;

function cloneService(service: BookingServiceFull): BookingServiceFull {
  return { ...service };
}

function toDetailBooking(booking: StoredBooking): Booking {
  return {
    id: booking.id,
    user_id: booking.user_id,
    service_id: booking.service_id,
    technician_id: booking.technician_id ?? null,
    address_id: booking.address_id ?? null,
    scheduled_slot_start: booking.scheduled_slot_start,
    scheduled_slot_end: booking.scheduled_slot_end,
    status: booking.status,
    problem_description: booking.problem_description ?? null,
    issue_type: booking.issue_type ?? null,
    device_type: booking.device_type ?? null,
    brand: booking.brand ?? null,
    model: booking.model ?? null,
    recipient_name: booking.recipient_name ?? null,
    phone: booking.phone ?? null,
    address_line_1: booking.address_line_1 ?? null,
    address_line_2: booking.address_line_2 ?? null,
    city: booking.city ?? null,
    postal_code: booking.postal_code ?? null,
    map_link: booking.map_link ?? null,
    customer_gender: booking.customer_gender ?? null,
    final_price: booking.final_price ?? null,
    cancelled_at: booking.cancelled_at ?? null,
    cancellation_reason: booking.cancellation_reason ?? null,
    cancellation_note: booking.cancellation_note ?? null,
    rescheduled_from_id: booking.rescheduled_from_id ?? null,
    created_at: booking.created_at,
    updated_at: booking.updated_at,
    service: booking.service
      ? (cloneService(booking.service as BookingServiceFull) as Booking["service"])
      : undefined,
  };
}

/**
 * Real create responses include the new snapshot/complaint columns but (per the
 * BK-1 proof) still omit technician_id/final_price/cancelled_at/
 * rescheduled_from_id. Keeping that asymmetry tests the optional Booking type.
 */
function toCreateBooking(booking: StoredBooking) {
  return {
    id: booking.id,
    user_id: booking.user_id,
    service_id: booking.service_id,
    address_id: booking.address_id ?? null,
    scheduled_slot_start: booking.scheduled_slot_start,
    scheduled_slot_end: booking.scheduled_slot_end,
    status: booking.status,
    problem_description: booking.problem_description ?? null,
    issue_type: booking.issue_type ?? null,
    device_type: booking.device_type ?? null,
    brand: booking.brand ?? null,
    model: booking.model ?? null,
    recipient_name: booking.recipient_name ?? null,
    phone: booking.phone ?? null,
    address_line_1: booking.address_line_1 ?? null,
    address_line_2: booking.address_line_2 ?? null,
    city: booking.city ?? null,
    postal_code: booking.postal_code ?? null,
    map_link: booking.map_link ?? null,
    customer_gender: booking.customer_gender ?? null,
    cancellation_reason: booking.cancellation_reason ?? null,
    cancellation_note: booking.cancellation_note ?? null,
    created_at: booking.created_at,
    updated_at: booking.updated_at,
    service: cloneService(booking.service as BookingServiceFull),
  };
}

function guard(): HttpResponse<{ message: string }> | null {
  if (!session.active) {
    return HttpResponse.json({ message: "Unauthenticated." }, { status: 401 });
  }
  return null;
}

function notFound(): HttpResponse<{ message: string }> {
  return HttpResponse.json({ message: "Not Found" }, { status: 404 });
}

function validationError(errors: Record<string, string[]>): HttpResponse<{ message: string; errors: Record<string, string[]> }> {
  return HttpResponse.json(
    { message: "The given data was invalid.", errors },
    { status: 422 },
  );
}

function domainError(message: string): HttpResponse<{ message: string }> {
  return HttpResponse.json({ message }, { status: 422 });
}

function conflictError(): HttpResponse<{ message: string }> {
  return domainError(
    "This time slot is no longer available. Please choose a different time.",
  );
}

function cutoffError(): HttpResponse<{ message: string }> {
  return domainError(
    "Bookings can only be cancelled at least 120 minutes before the scheduled slot.",
  );
}

function alreadyCancelledError(): HttpResponse<{ message: string }> {
  return domainError("This booking has already been cancelled.");
}

function asBookingStatus(value: unknown): BookingStatus {
  const allowed: BookingStatus[] = [
    "pending",
    "confirmed",
    "technician_on_the_way",
    "completed",
    "cancelled",
  ];
  return typeof value === "string" && (allowed as string[]).includes(value)
    ? (value as BookingStatus)
    : "pending";
}

function asIssueType(value: unknown): IssueType | null {
  return typeof value === "string" && (ISSUE_TYPES as readonly string[]).includes(value)
    ? (value as IssueType)
    : null;
}

function asDeviceType(value: unknown): DeviceType | null {
  return typeof value === "string" && (DEVICE_TYPES as readonly string[]).includes(value)
    ? (value as DeviceType)
    : null;
}

function trimmedString(value: unknown): string | null {
  return typeof value === "string" ? value.trim() : null;
}

function validateBookingBody(
  body: Record<string, unknown>,
): Record<string, string[]> {
  const errors: Record<string, string[]> = {};

  if (body.service_id === undefined || body.service_id === null) {
    errors.service_id = ["The service id field is required."];
  }
  if (!body.scheduled_slot_start) {
    errors.scheduled_slot_start = ["The scheduled slot start field is required."];
  }
  if (!body.scheduled_slot_end) {
    errors.scheduled_slot_end = ["The scheduled slot end field is required."];
  }
  if (body.address_id === undefined || body.address_id === null) {
    errors.address_id = ["The address id field is required."];
  }

  if (body.issue_type === undefined || body.issue_type === null || body.issue_type === "") {
    errors.issue_type = ["The issue type field is required."];
  } else if (!asIssueType(body.issue_type)) {
    errors.issue_type = ["The selected issue type is invalid."];
  }

  if (body.device_type === undefined || body.device_type === null || body.device_type === "") {
    errors.device_type = ["The device type field is required."];
  } else if (!asDeviceType(body.device_type)) {
    errors.device_type = ["The selected device type is invalid."];
  }

  const brand = trimmedString(body.brand);
  if (!brand) {
    errors.brand = ["The brand field is required."];
  } else if (brand.length > 100) {
    errors.brand = ["The brand field must not be greater than 100 characters."];
  }

  if (body.model !== undefined && body.model !== null && body.model !== "") {
    const model = trimmedString(body.model);
    if (model === null) {
      errors.model = ["The model field must be a string."];
    } else if (model.length > 100) {
      errors.model = ["The model field must not be greater than 100 characters."];
    }
  }

  const problem = trimmedString(body.problem_description);
  if (!problem) {
    errors.problem_description = ["The problem description field is required."];
  } else if (problem.length < 10) {
    errors.problem_description = [
      "The problem description field must be at least 10 characters.",
    ];
  } else if (problem.length > 2000) {
    errors.problem_description = [
      "The problem description field must not be greater than 2000 characters.",
    ];
  }

  return errors;
}

function buildSlots(date: string): Array<{ start: string; end: string }> {
  // 09:00-18:00 Asia/Karachi (+05:00), 60 min duration, 15 min buffer.
  const starts = ["09:00:00", "10:15:00", "11:30:00", "12:45:00", "14:00:00", "15:15:00", "16:30:00"];
  const ends = ["10:00:00", "11:15:00", "12:30:00", "13:45:00", "15:00:00", "16:15:00", "17:30:00"];
  return starts.map((start, index) => ({
    start: `${date}T${start}+05:00`,
    end: `${date}T${ends[index]}+05:00`,
  }));
}

function overlaps(startA: string, endA: string, startB: string, endB: string): boolean {
  const aStart = Date.parse(startA);
  const aEnd = Date.parse(endA);
  const bStart = Date.parse(startB);
  const bEnd = Date.parse(endB);
  if ([aStart, aEnd, bStart, bEnd].some(Number.isNaN)) return false;
  return aStart < bEnd && aEnd > bStart;
}

function hasOverlapConflict(
  serviceId: number,
  start: string,
  end: string,
  excludeBookingId?: number,
): boolean {
  return bookings.some(
    (b) =>
      b.id !== excludeBookingId &&
      b.service_id === serviceId &&
      b.status !== "cancelled" &&
      overlaps(start, end, b.scheduled_slot_start, b.scheduled_slot_end),
  );
}

export function resetBookingsSource() {
  bookings = [];
  nextBookingId = 100;
  availabilityService = { ...defaultAvailabilityService };
  bookingService = { ...defaultBookingService };
  forceConflict = false;
  forceCancelCutoff = false;
  bookingUserGender = "male";
  serviceableCities = ["Lahore", "Karachi"];
  lastBookingCreateBody = null;
}

export function setBookingConflictError(enabled: boolean) {
  forceConflict = enabled;
}

export function setBookingCancelCutoffError(enabled: boolean) {
  forceCancelCutoff = enabled;
}

export function setBookingUserGender(gender: Gender | null) {
  bookingUserGender = gender;
}

export function setServiceableCities(cities: string[]) {
  serviceableCities = [...cities];
}

export function setAvailabilityService(service: AvailabilityService) {
  availabilityService = { ...service };
  bookingService = {
    ...defaultBookingService,
    id: service.id,
    slug: service.slug,
    duration_minutes: service.duration_minutes,
  };
}

/** The exact last POST /bookings body, for a wizard payload assertion. */
export function getLastBookingCreateBody(): Record<string, unknown> | null {
  return lastBookingCreateBody;
}

export const bookingsHandlers = [
  http.get(`${API_URL}/serviceable-areas`, () => {
    callCounts.serviceableAreas += 1;
    return HttpResponse.json({
      cities: [...serviceableCities],
      restricted: serviceableCities.length > 0,
    });
  }),

  http.get(`${API_URL}/services/:slug/availability`, ({ params, request }) => {
    callCounts.bookingAvailability += 1;
    const slug = String(params.slug);
    if (slug !== availabilityService.slug) {
      return notFound();
    }

    const url = new URL(request.url);
    const date = url.searchParams.get("date");
    const mode = url.searchParams.get("mode");
    if (!date) {
      return validationError({ date: ["The date field is required."] });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return validationError({ date: ["The date field must match the format Y-m-d."] });
    }
    if (mode !== null && mode !== "nearest") {
      return validationError({ mode: ["The selected mode is invalid."] });
    }

    const slots = buildSlots(date);
    const payload: Record<string, unknown> = {
      service: { ...availabilityService },
      date,
      timezone: "Asia/Karachi",
      slots,
    };
    if (mode === "nearest") {
      payload.nearest_slot = slots[0] ?? null;
    }
    return HttpResponse.json(payload);
  }),

  http.post(`${API_URL}/bookings`, async ({ request }) => {
    callCounts.bookingCreate += 1;
    const denied = guard();
    if (denied) return denied;

    const body = (await request.json()) as Record<string, unknown>;
    lastBookingCreateBody = body;
    const errors = validateBookingBody(body);
    if (Object.keys(errors).length > 0) {
      return validationError(errors);
    }

    const addressId = Number(body.address_id);
    const address = getAddressesSource().find(
      (candidate) => candidate.id === addressId && candidate.user_id === 7,
    );
    if (!address) {
      return notFound();
    }

    if (bookingUserGender === null) {
      return domainError("Please set your gender in your profile before booking.");
    }
    if (address.map_link === null || address.map_link.trim() === "") {
      return domainError(
        "Please add a Google Maps link to this address before booking.",
      );
    }
    if (
      serviceableCities.length > 0 &&
      !serviceableCities.some(
        (city) => city.toLowerCase() === address.city.toLowerCase(),
      )
    ) {
      return domainError(
        `We do not currently serve ${address.city}. Please choose an address in a served area.`,
      );
    }

    const start = String(body.scheduled_slot_start);
    const end = String(body.scheduled_slot_end);
    const serviceId = Number(body.service_id);
    if (forceConflict || hasOverlapConflict(serviceId, start, end)) {
      return conflictError();
    }

    const id = nextBookingId++;
    const issueType = asIssueType(body.issue_type);
    const deviceType = asDeviceType(body.device_type);
    const booking: StoredBooking = {
      id,
      user_id: 7,
      service_id: serviceId,
      technician_id: null,
      address_id: addressId,
      scheduled_slot_start: start,
      scheduled_slot_end: end,
      status: "pending",
      problem_description: trimmedString(body.problem_description),
      issue_type: issueType,
      device_type: deviceType,
      brand: trimmedString(body.brand),
      model: trimmedString(body.model),
      recipient_name: address.recipient_name,
      phone: address.phone,
      address_line_1: address.address_line_1,
      address_line_2: address.address_line_2,
      city: address.city,
      postal_code: address.postal_code,
      map_link: address.map_link,
      customer_gender: bookingUserGender,
      final_price: null,
      cancelled_at: null,
      cancellation_reason: null,
      cancellation_note: null,
      rescheduled_from_id: null,
      created_at: "2026-11-23T10:00:00.000000Z",
      updated_at: "2026-11-23T10:00:00.000000Z",
      service: cloneService({
        ...bookingService,
        id: serviceId,
      }) as Booking["service"],
    };
    bookings.push(booking);
    return HttpResponse.json({ booking: toCreateBooking(booking) }, { status: 201 });
  }),

  http.get(`${API_URL}/bookings`, ({ request }) => {
    callCounts.bookings += 1;
    const denied = guard();
    if (denied) return denied;

    const url = new URL(request.url);
    const pageRaw = url.searchParams.get("page");
    const page = pageRaw ? Math.max(1, Number(pageRaw) || 1) : 1;
    const perPage = 15;
    const userBookings = bookings.filter((b) => b.user_id === 7).map(toDetailBooking);
    const total = userBookings.length;
    const lastPage = Math.max(1, Math.ceil(total / perPage));
    const startIndex = (page - 1) * perPage;
    const data = userBookings.slice(startIndex, startIndex + perPage);
    const from = data.length > 0 ? startIndex + 1 : null;
    const to = data.length > 0 ? startIndex + data.length : null;
    const base = `${API_URL}/bookings`;
    const pageUrl = (p: number) => `${base}?page=${p}`;

    return HttpResponse.json({
      bookings: {
        current_page: page,
        data,
        first_page_url: pageUrl(1),
        from,
        last_page: lastPage,
        last_page_url: pageUrl(lastPage),
        links: [
          { url: page > 1 ? pageUrl(page - 1) : null, label: "&laquo; Previous", active: false, page: page > 1 ? page - 1 : null },
          { url: pageUrl(page), label: String(page), active: true, page },
          { url: page < lastPage ? pageUrl(page + 1) : null, label: "Next &raquo;", active: false, page: page < lastPage ? page + 1 : null },
        ],
        next_page_url: page < lastPage ? pageUrl(page + 1) : null,
        path: base,
        per_page: perPage,
        prev_page_url: page > 1 ? pageUrl(page - 1) : null,
        to,
        total,
      },
    });
  }),

  http.get(`${API_URL}/bookings/:id`, ({ params }) => {
    callCounts.bookingShow += 1;
    const denied = guard();
    if (denied) return denied;
    const id = Number(params.id);
    const booking = bookings.find((b) => b.id === id && b.user_id === 7);
    if (!booking) return notFound();
    return HttpResponse.json({ booking: toDetailBooking(booking) });
  }),

  http.post(`${API_URL}/bookings/:id/cancel`, ({ params }) => {
    callCounts.bookingCancel += 1;
    const denied = guard();
    if (denied) return denied;
    const id = Number(params.id);
    const booking = bookings.find((b) => b.id === id && b.user_id === 7);
    if (!booking) return notFound();
    if (booking.status === "cancelled") {
      return alreadyCancelledError();
    }
    if (forceCancelCutoff) {
      return cutoffError();
    }
    booking.status = asBookingStatus("cancelled");
    booking.cancelled_at = "2026-11-23T10:05:00.000000Z";
    booking.cancellation_reason = "customer";
    booking.updated_at = "2026-11-23T10:05:00.000000Z";
    return HttpResponse.json({ booking: toDetailBooking(booking) });
  }),

  http.post(`${API_URL}/bookings/:id/reschedule`, async ({ params, request }) => {
    callCounts.bookingReschedule += 1;
    const denied = guard();
    if (denied) return denied;
    const id = Number(params.id);
    const old = bookings.find((b) => b.id === id && b.user_id === 7);
    if (!old) return notFound();

    const body = (await request.json()) as Record<string, unknown>;
    const errors: Record<string, string[]> = {};
    if (!body.scheduled_slot_start) {
      errors.scheduled_slot_start = ["The scheduled slot start field is required."];
    }
    if (!body.scheduled_slot_end) {
      errors.scheduled_slot_end = ["The scheduled slot end field is required."];
    }
    if (Object.keys(errors).length > 0) return validationError(errors);

    if (old.status !== "pending" && old.status !== "confirmed") {
      return domainError("This booking cannot be rescheduled.");
    }

    const start = String(body.scheduled_slot_start);
    const end = String(body.scheduled_slot_end);
    const startMs = Date.parse(start);
    const endMs = Date.parse(end);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return validationError({
        scheduled_slot_end: [
          "The scheduled slot end field must be a date after scheduled slot start.",
        ],
      });
    }
    if (forceConflict || hasOverlapConflict(old.service_id, start, end, old.id)) {
      return conflictError();
    }

    // BE7b: the replacement carries the old booking's status (pending stays
    // pending, confirmed stays confirmed) while the old row is cancelled with
    // reason "rescheduled". Capture it before mutating the old row.
    const carriedStatus = old.status;

    old.status = asBookingStatus("cancelled");
    old.cancelled_at = "2026-11-23T10:05:00.000000Z";
    old.cancellation_reason = "rescheduled";
    old.cancellation_note = null;
    old.updated_at = "2026-11-23T10:05:00.000000Z";

    const newId = nextBookingId++;
    const rescheduled: StoredBooking = {
      ...old,
      id: newId,
      scheduled_slot_start: start,
      scheduled_slot_end: end,
      status: carriedStatus,
      cancelled_at: null,
      cancellation_reason: null,
      cancellation_note: null,
      rescheduled_from_id: old.id,
      created_at: "2026-11-23T10:05:00.000000Z",
      updated_at: "2026-11-23T10:05:00.000000Z",
    };
    bookings.push(rescheduled);
    return HttpResponse.json(
      { booking: toDetailBooking(rescheduled) },
      { status: 201 },
    );
  }),
];
