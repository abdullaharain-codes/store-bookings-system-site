import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cancelBooking,
  createBooking,
  getBooking,
  getBookings,
  getServiceableAreas,
  getServiceAvailability,
  rescheduleBooking,
  useAuthStore,
  type BookingStatus,
  type CreateBookingData,
} from "@ecommerce/api-client";
import { callCounts, session } from "./handlers";
import {
  resetBookingsSource,
  seedBooking,
  setBookingBusinessTimezone,
  setBookingCancelCutoffError,
  setBookingConflictError,
  setBookingCutoffMinutes,
  setBookingUserGender,
  setServiceableCities,
} from "./handlers-bookings";
import { setAddressesSource, testAddresses } from "./handlers-addresses";
import { recordedRequests } from "./server";

const testUser = {
  id: 7,
  name: "Ada Lovelace",
  email: "ada@example.test",
  role: { id: 2, name: "Customer", slug: "customer" },
};

const FUTURE_START = "2099-11-24T09:00:00.000000Z";
const FUTURE_END = "2099-11-24T10:00:00.000000Z";
const NEXT_FUTURE_START = "2099-11-25T09:00:00.000000Z";
const NEXT_FUTURE_END = "2099-11-25T10:00:00.000000Z";
const LATER_FUTURE_START = "2099-11-26T09:00:00.000000Z";
const LATER_FUTURE_END = "2099-11-26T10:00:00.000000Z";

function minutesFromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function bookingPayload(
  overrides: Partial<CreateBookingData> = {},
): CreateBookingData {
  return {
    service_id: 1,
    scheduled_slot_start: FUTURE_START,
    scheduled_slot_end: FUTURE_END,
    address_id: 1,
    issue_type: "hardware",
    device_type: "laptop",
    brand: "Dell",
    model: "XPS 13",
    problem_description: "The screen flickers after startup.",
    ...overrides,
  };
}

describe("bookings MSW agreement (B5-1 contract)", () => {
  beforeEach(() => {
    resetBookingsSource();
    setBookingConflictError(false);
    setBookingCancelCutoffError(false);
    setBookingCutoffMinutes(120);
    setBookingBusinessTimezone("Asia/Karachi");
    setBookingUserGender("male");
    setServiceableCities(["Lahore", "Karachi"]);
    setAddressesSource(testAddresses);
    session.start();
    useAuthStore.setState({
      user: testUser,
      isAuthenticated: true,
      isSessionChecked: true,
    });
  });

  afterEach(() => {
    session.end();
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isSessionChecked: false,
    });
  });

  it("GET /services/{slug}/availability returns service/date/timezone/slots envelope", async () => {
    const result = await getServiceAvailability("ac-repair", "2026-11-24");

    expect(callCounts.bookingAvailability).toBe(1);
    expect(result).toMatchObject({
      service: { slug: "ac-repair", duration_minutes: 60 },
      date: "2026-11-24",
      timezone: "Asia/Karachi",
    });
    expect(Array.isArray(result.slots)).toBe(true);
    expect(result.slots[0]).toMatchObject({
      start: expect.any(String),
      end: expect.any(String),
    });
    expect(recordedRequests).toContain("GET /api/v1/services/ac-repair/availability");
  });

  it("GET /services/{slug}/availability with mode=nearest returns nearest_slot", async () => {
    const result = await getServiceAvailability("ac-repair", "2026-11-24", "nearest");

    expect(result.nearest_slot === null || typeof result.nearest_slot === "object").toBe(true);
    const req = recordedRequests.find((r) => r.includes("/api/v1/services/ac-repair/availability"));
    expect(req).toBeDefined();
  });

  it("POST /bookings returns 201 with the complaint and address snapshot fields", async () => {
    const result = await createBooking(bookingPayload());

    expect(callCounts.bookingCreate).toBe(1);
    expect(result.booking).toMatchObject({
      user_id: 7,
      service_id: 1,
      status: "pending",
      issue_type: "hardware",
      device_type: "laptop",
      brand: "Dell",
      model: "XPS 13",
      problem_description: "The screen flickers after startup.",
      recipient_name: "Ali Khan",
      phone: "03001234567",
      address_line_1: "12 Mall Road",
      address_line_2: "Gulberg III",
      city: "Lahore",
      postal_code: "54000",
      map_link: "https://www.google.com/maps/place/Lahore",
      customer_gender: "male",
    });
    expect(recordedRequests).toContain("POST /api/v1/bookings");
  });

  it("POST /bookings returns a 422 errors bag for every missing required field", async () => {
    await expect(createBooking({} as CreateBookingData)).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message: "The given data was invalid.",
          errors: {
            service_id: expect.any(Array),
            scheduled_slot_start: expect.any(Array),
            scheduled_slot_end: expect.any(Array),
            address_id: expect.any(Array),
            issue_type: expect.any(Array),
            device_type: expect.any(Array),
            brand: expect.any(Array),
            problem_description: expect.any(Array),
          },
        },
      },
    });
  });

  it("POST /bookings mirrors the enum and length rules", async () => {
    await expect(
      createBooking(
        bookingPayload({
          issue_type: "battery" as never,
          device_type: "tv" as never,
          brand: "x".repeat(101),
          model: "y".repeat(101),
          problem_description: "short",
        }),
      ),
    ).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          errors: {
            issue_type: ["The selected issue type is invalid."],
            device_type: ["The selected device type is invalid."],
            brand: ["The brand field must not be greater than 100 characters."],
            model: ["The model field must not be greater than 100 characters."],
            problem_description: [
              "The problem description field must be at least 10 characters.",
            ],
          },
        },
      },
    });
  });

  it("POST /bookings rejects a missing profile gender with the real server message", async () => {
    setBookingUserGender(null);

    await expect(createBooking(bookingPayload())).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message: "Please set your gender in your profile before booking.",
        },
      },
    });
  });

  it("POST /bookings rejects an address without a map link with the real server message", async () => {
    setAddressesSource(
      testAddresses.map((address) =>
        address.id === 1 ? { ...address, map_link: null } : address,
      ),
    );

    await expect(createBooking(bookingPayload())).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message:
            "Please add a Google Maps link to this address before booking.",
        },
      },
    });
  });

  it("POST /bookings rejects a city outside the serviceable list with the real server message", async () => {
    setServiceableCities(["Karachi"]);

    await expect(createBooking(bookingPayload())).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message:
            "We do not currently serve Lahore. Please choose an address in a served area.",
        },
      },
    });
  });

  it("GET /serviceable-areas is public and an empty list means no restriction", async () => {
    session.end();
    setServiceableCities([]);

    const areas = await getServiceableAreas();
    expect(areas).toEqual({ cities: [], restricted: false });

    session.start();
    const created = await createBooking(bookingPayload());
    expect(created.booking.city).toBe("Lahore");
  });

  it("GET /serviceable-areas returns the configured cities and restricted flag", async () => {
    setServiceableCities(["Karachi"]);

    const result = await getServiceableAreas();

    expect(callCounts.serviceableAreas).toBe(1);
    expect(result).toEqual({ cities: ["Karachi"], restricted: true });
    expect(recordedRequests).toContain("GET /api/v1/serviceable-areas");
  });

  it("POST /bookings conflict returns 422 with real server message", async () => {
    setBookingConflictError(true);

    await expect(createBooking(bookingPayload())).rejects.toMatchObject({
      response: {
        status: 422,
        data: { message: "This time slot is no longer available. Please choose a different time." },
      },
    });
  });

  it("GET /bookings returns paginator envelope under bookings key", async () => {
    await createBooking(bookingPayload());

    const result = await getBookings();

    expect(callCounts.bookings).toBe(1);
    expect(result.bookings).toMatchObject({
      data: expect.any(Array),
      total: expect.any(Number),
      per_page: expect.any(Number),
      current_page: expect.any(Number),
    });
    expect(result.bookings.total).toBe(1);
    expect(recordedRequests).toContain("GET /api/v1/bookings");
  });

  it("GET /bookings/{id} returns booking detail envelope", async () => {
    const created = await createBooking(bookingPayload());

    const result = await getBooking(created.booking.id);

    expect(callCounts.bookingShow).toBe(1);
    expect(result.booking).toMatchObject({
      id: created.booking.id,
      status: "pending",
      issue_type: "hardware",
      device_type: "laptop",
      brand: "Dell",
    });
    expect(recordedRequests).toContain(`GET /api/v1/bookings/${created.booking.id}`);
  });

  it("POST /bookings/{id}/cancel returns cancelled booking with a customer reason", async () => {
    const created = await createBooking(bookingPayload());

    const result = await cancelBooking(created.booking.id);

    expect(callCounts.bookingCancel).toBe(1);
    expect(result.booking.status).toBe("cancelled");
    expect(result.booking.cancellation_reason).toBe("customer");
    expect(result.booking.can_cancel).toBe(false);
    expect(result.booking.can_reschedule).toBe(false);
    expect(result.booking.cancel_blocked_reason).toBe(
      "This booking has already been cancelled.",
    );
    expect(result.booking.reschedule_blocked_reason).toBe(
      "A cancelled booking cannot be rescheduled.",
    );
    expect(result.booking.service).toMatchObject({
      id: 1,
      slug: "ac-repair",
    });
    expect(recordedRequests).toContain(`POST /api/v1/bookings/${created.booking.id}/cancel`);
  });

  it("cancel cutoff rejection returns 422 with real server message", async () => {
    const created = await createBooking(bookingPayload());
    setBookingCancelCutoffError(true);

    await expect(cancelBooking(created.booking.id)).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message: "Bookings can only be cancelled at least 120 minutes before the scheduled slot.",
        },
      },
    });
  });

  it("unknown booking returns 404 with Not Found message", async () => {
    await expect(getBooking(999999)).rejects.toMatchObject({
      response: { status: 404, data: { message: "Not Found" } },
    });
  });

  it("availability slots use +05:00 business-timezone offset strings", async () => {
    const result = await getServiceAvailability("ac-repair", "2026-11-24");
    expect(result.slots.length).toBeGreaterThan(0);
    expect(result.slots[0].start).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:00$/);
    expect(result.slots[0].end).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:00$/);
  });

  it("create response omits technician_id/final_price/cancelled_at/rescheduled_from_id and includes full service object", async () => {
    const result = await createBooking(bookingPayload());

    expect(result.booking).not.toHaveProperty("technician_id");
    expect(result.booking).not.toHaveProperty("final_price");
    expect(result.booking).not.toHaveProperty("cancelled_at");
    expect(result.booking).not.toHaveProperty("rescheduled_from_id");
    expect(result.booking.service).toMatchObject({
      id: expect.any(Number),
      name: expect.any(String),
      slug: expect.any(String),
      description: expect.anything(),
      price_min: expect.any(String),
      price_max: expect.any(String),
      duration_minutes: expect.any(Number),
      is_published: expect.any(Boolean),
      created_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
      updated_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
    });
    expect(result.booking.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
  });

  it("show and list responses include technician_id/final_price/cancelled_at/rescheduled_from_id", async () => {
    const created = await createBooking(bookingPayload());
    const show = await getBooking(created.booking.id);
    expect(show.booking).toHaveProperty("technician_id", null);
    expect(show.booking).toHaveProperty("final_price", null);
    expect(show.booking).toHaveProperty("cancelled_at", null);
    expect(show.booking).toHaveProperty("rescheduled_from_id", null);
    expect(show.booking).toHaveProperty("cancellation_reason", null);
    expect(show.booking).toHaveProperty("cancellation_note", null);

    const list = await getBookings();
    const item = list.bookings.data.find((b) => b.id === created.booking.id);
    expect(item).toBeDefined();
    expect(item).toHaveProperty("technician_id", null);
    expect(item).toHaveProperty("final_price", null);
    expect(item).toHaveProperty("cancelled_at", null);
    expect(item).toHaveProperty("rescheduled_from_id", null);
  });

  it("list returns full Laravel paginator shape and honours ?page", async () => {
    await createBooking(bookingPayload());
    const result = await getBookings(2);
    expect(result.bookings).toMatchObject({
      current_page: 2,
      data: expect.any(Array),
      first_page_url: expect.any(String),
      from: null,
      last_page: expect.any(Number),
      last_page_url: expect.any(String),
      links: expect.any(Array),
      next_page_url: null,
      path: expect.any(String),
      per_page: 15,
      prev_page_url: expect.any(String),
      to: null,
      total: expect.any(Number),
    });
    expect(result.bookings.links[0]).toMatchObject({
      url: expect.anything(),
      label: expect.any(String),
      active: expect.any(Boolean),
    });
  });

  it("real overlap conflict against stored booking returns 422 with real message; cancelled booking frees slot", async () => {
    const first = await createBooking(bookingPayload({ address_id: 1 }));
    await expect(
      createBooking(bookingPayload({ address_id: 1 })),
    ).rejects.toMatchObject({
      response: {
        status: 422,
        data: { message: "This time slot is no longer available. Please choose a different time." },
      },
    });

    await cancelBooking(first.booking.id);
    const afterCancel = await createBooking(bookingPayload({ address_id: 1 }));
    expect(afterCancel.booking.status).toBe("pending");
  });

  it("cancelling an already cancelled booking returns 422 with real message", async () => {
    const created = await createBooking(bookingPayload());
    await cancelBooking(created.booking.id);
    await expect(cancelBooking(created.booking.id)).rejects.toMatchObject({
      response: {
        status: 422,
        data: { message: "This booking has already been cancelled." },
      },
    });
  });

  it("booking with an address_id the user does not own returns 404 Not Found", async () => {
    await expect(
      createBooking(bookingPayload({ address_id: 999999 })),
    ).rejects.toMatchObject({
      response: { status: 404, data: { message: "Not Found" } },
    });
  });

  it("POST /bookings/{id}/reschedule creates a new booking and cancels the old one", async () => {
    const created = await createBooking(bookingPayload());

    const result = await rescheduleBooking(created.booking.id, {
      scheduled_slot_start: NEXT_FUTURE_START,
      scheduled_slot_end: NEXT_FUTURE_END,
    });

    expect(callCounts.bookingReschedule).toBe(1);
    expect(result.booking).toMatchObject({
      status: "pending",
      issue_type: "hardware",
      device_type: "laptop",
      brand: "Dell",
      city: "Lahore",
      rescheduled_from_id: created.booking.id,
    });
    expect(result.booking.id).not.toBe(created.booking.id);

    const old = await getBooking(created.booking.id);
    expect(old.booking.status).toBe("cancelled");
    expect(old.booking.cancellation_reason).toBe("rescheduled");
    expect(recordedRequests).toContain(
      `POST /api/v1/bookings/${created.booking.id}/reschedule`,
    );
  });

  it("rescheduling into a taken slot returns the real 422 conflict message", async () => {
    const first = await createBooking(bookingPayload());
    const second = await createBooking(
      bookingPayload({
        scheduled_slot_start: NEXT_FUTURE_START,
        scheduled_slot_end: NEXT_FUTURE_END,
      }),
    );

    await expect(
      rescheduleBooking(second.booking.id, {
        scheduled_slot_start: first.booking.scheduled_slot_start,
        scheduled_slot_end: first.booking.scheduled_slot_end,
      }),
    ).rejects.toMatchObject({
      response: {
        status: 422,
        data: { message: "This time slot is no longer available. Please choose a different time." },
      },
    });
  });

  it("GET /bookings is newest-first, 15 per page, and reports last_page/total with a page-2 remainder", async () => {
    for (let id = 1; id <= 16; id += 1) {
      const createdAt = `2026-01-${String(id).padStart(2, "0")}T10:00:00.000000Z`;
      seedBooking({
        id,
        status: "pending",
        scheduled_slot_start: FUTURE_START,
        scheduled_slot_end: FUTURE_END,
        created_at: createdAt,
        updated_at: createdAt,
      });
    }

    const firstPage = await getBookings();
    expect(firstPage.bookings.total).toBe(16);
    expect(firstPage.bookings.per_page).toBe(15);
    expect(firstPage.bookings.last_page).toBe(2);
    expect(firstPage.bookings.current_page).toBe(1);
    expect(firstPage.bookings.from).toBe(1);
    expect(firstPage.bookings.to).toBe(15);
    expect(firstPage.bookings.data).toHaveLength(15);
    expect(firstPage.bookings.data.map((booking) => booking.id)).toEqual([
      16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2,
    ]);

    const secondPage = await getBookings(2);
    expect(secondPage.bookings.total).toBe(16);
    expect(secondPage.bookings.last_page).toBe(2);
    expect(secondPage.bookings.current_page).toBe(2);
    expect(secondPage.bookings.from).toBe(16);
    expect(secondPage.bookings.to).toBe(16);
    expect(secondPage.bookings.data.map((booking) => booking.id)).toEqual([1]);
  });

  it("GET /bookings breaks equal created_at values by id DESC", async () => {
    const createdAt = "2026-02-01T10:00:00.000000Z";
    seedBooking({
      id: 41,
      scheduled_slot_start: FUTURE_START,
      scheduled_slot_end: FUTURE_END,
      created_at: createdAt,
      updated_at: createdAt,
    });
    seedBooking({
      id: 42,
      scheduled_slot_start: NEXT_FUTURE_START,
      scheduled_slot_end: NEXT_FUTURE_END,
      created_at: createdAt,
      updated_at: createdAt,
    });

    const result = await getBookings();

    expect(result.bookings.data.map((booking) => booking.id)).toEqual([42, 41]);
  });

  it("list, show, create, cancel and reschedule responses carry the five server action keys", async () => {
    const allowedActions = {
      can_cancel: true,
      can_reschedule: true,
      cancel_blocked_reason: null,
      reschedule_blocked_reason: null,
      business_timezone: "Asia/Karachi",
    };

    const created = await createBooking(bookingPayload());
    expect(created.booking).toMatchObject(allowedActions);

    const shown = await getBooking(created.booking.id);
    expect(shown.booking).toMatchObject(allowedActions);

    const list = await getBookings();
    const listed = list.bookings.data.find(
      (booking) => booking.id === created.booking.id,
    );
    expect(listed).toBeDefined();
    expect(listed).toMatchObject({
      ...allowedActions,
      service: expect.objectContaining({
        id: 1,
        slug: "ac-repair",
      }),
    });

    const cancelled = await cancelBooking(created.booking.id);
    expect(cancelled.booking).toMatchObject({
      can_cancel: false,
      can_reschedule: false,
      cancel_blocked_reason: "This booking has already been cancelled.",
      reschedule_blocked_reason: "A cancelled booking cannot be rescheduled.",
      business_timezone: "Asia/Karachi",
    });

    const pending = await createBooking(
      bookingPayload({
        scheduled_slot_start: NEXT_FUTURE_START,
        scheduled_slot_end: NEXT_FUTURE_END,
      }),
    );
    const rescheduled = await rescheduleBooking(pending.booking.id, {
      scheduled_slot_start: LATER_FUTURE_START,
      scheduled_slot_end: LATER_FUTURE_END,
    });
    expect(rescheduled.booking).toMatchObject(allowedActions);
  });

  it("cancel rejects completed, already-cancelled and technician-on-the-way rows with exact messages", async () => {
    const completed = seedBooking({ status: "completed" });
    await expect(cancelBooking(completed.id)).rejects.toMatchObject({
      response: {
        status: 422,
        data: { message: "A completed booking cannot be cancelled." },
      },
    });

    const cancelled = seedBooking({ status: "cancelled" });
    await expect(cancelBooking(cancelled.id)).rejects.toMatchObject({
      response: {
        status: 422,
        data: { message: "This booking has already been cancelled." },
      },
    });

    const technician = seedBooking({ status: "technician_on_the_way" });
    await expect(cancelBooking(technician.id)).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message:
            "This booking cannot be cancelled because the technician is already on the way.",
        },
      },
    });
  });

  it("cancel rejects inside the configured cutoff with the configured minutes", async () => {
    setBookingCutoffMinutes(45);
    const booking = seedBooking({
      scheduled_slot_start: minutesFromNow(30),
      scheduled_slot_end: minutesFromNow(90),
    });

    await expect(cancelBooking(booking.id)).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message:
            "Bookings can only be cancelled at least 45 minutes before the scheduled slot.",
        },
      },
    });
  });

  it("reschedule rejects completed, cancelled, technician and unknown statuses with exact messages", async () => {
    const target = {
      scheduled_slot_start: NEXT_FUTURE_START,
      scheduled_slot_end: NEXT_FUTURE_END,
    };
    const cases: Array<[BookingStatus, string]> = [
      ["completed", "A completed booking cannot be rescheduled."],
      ["cancelled", "A cancelled booking cannot be rescheduled."],
      [
        "technician_on_the_way",
        "This booking cannot be rescheduled because the technician is already on the way.",
      ],
      ["on_hold" as BookingStatus, "Only pending or confirmed bookings can be rescheduled."],
    ];

    for (const [status, message] of cases) {
      const booking = seedBooking({ status });
      await expect(rescheduleBooking(booking.id, target)).rejects.toMatchObject({
        response: { status: 422, data: { message } },
      });
    }
  });

  it("reschedule rejects inside the configured cutoff with the configured minutes", async () => {
    setBookingCutoffMinutes(90);
    const booking = seedBooking({
      scheduled_slot_start: minutesFromNow(30),
      scheduled_slot_end: minutesFromNow(90),
    });

    await expect(
      rescheduleBooking(booking.id, {
        scheduled_slot_start: NEXT_FUTURE_START,
        scheduled_slot_end: NEXT_FUTURE_END,
      }),
    ).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message:
            "Bookings can only be rescheduled at least 90 minutes before the scheduled slot.",
        },
      },
    });
  });

  it("reschedule rejects the current slot with the exact same-slot message", async () => {
    const booking = seedBooking({
      scheduled_slot_start: FUTURE_START,
      scheduled_slot_end: FUTURE_END,
    });

    await expect(
      rescheduleBooking(booking.id, {
        scheduled_slot_start: FUTURE_START,
        scheduled_slot_end: FUTURE_END,
      }),
    ).rejects.toMatchObject({
      response: {
        status: 422,
        data: {
          message: "The new booking slot must be different from the current slot.",
        },
      },
    });
  });

  it("cancelled and completed list rows expose non-null server block reasons", async () => {
    const cancelled = seedBooking({ status: "cancelled" });
    const completed = seedBooking({ status: "completed" });

    const list = await getBookings();
    const cancelledRow = list.bookings.data.find(
      (booking) => booking.id === cancelled.id,
    );
    const completedRow = list.bookings.data.find(
      (booking) => booking.id === completed.id,
    );

    expect(cancelledRow).toMatchObject({
      can_cancel: false,
      can_reschedule: false,
      cancel_blocked_reason: "This booking has already been cancelled.",
      reschedule_blocked_reason: "A cancelled booking cannot be rescheduled.",
    });
    expect(completedRow).toMatchObject({
      can_cancel: false,
      can_reschedule: false,
      cancel_blocked_reason: "A completed booking cannot be cancelled.",
      reschedule_blocked_reason: "A completed booking cannot be rescheduled.",
    });
  });

  it("uses the configured business timezone on booking responses", async () => {
    setBookingBusinessTimezone("Asia/Dubai");
    const booking = seedBooking({
      scheduled_slot_start: FUTURE_START,
      scheduled_slot_end: FUTURE_END,
    });

    const shown = await getBooking(booking.id);
    expect(shown.booking.business_timezone).toBe("Asia/Dubai");
    const list = await getBookings();
    expect(
      list.bookings.data.find((row) => row.id === booking.id)?.business_timezone,
    ).toBe("Asia/Dubai");
    const created = await createBooking(
      bookingPayload({
        scheduled_slot_start: NEXT_FUTURE_START,
        scheduled_slot_end: NEXT_FUTURE_END,
      }),
    );
    expect(created.booking.business_timezone).toBe("Asia/Dubai");
  });
});
