import { beforeEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { useAuthStore, type Booking } from "@ecommerce/api-client";
import { HttpResponse, http } from "msw";
import { API_URL, session, testUser } from "../../test/handlers";
import {
  seedBooking,
  setBookingBusinessTimezone,
} from "../../test/handlers-bookings";
import { server } from "../../test/server";
import { renderWithProviders } from "../../test/utils";
import {
  BOOKING_RESCHEDULE_BANNER,
  BOOKING_RESCHEDULE_BANNER_ANNOUNCEMENT,
  BOOKING_RESCHEDULE_LINK_LABEL,
} from "./booking-copy";
import { BookingDetailView } from "./BookingDetailView";

function h1Count() {
  return document.querySelectorAll("h1").length;
}

function nearSlotStart() {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString();
}

describe("BookingDetailView reschedule entry", () => {
  beforeEach(() => {
    session.start();
    useAuthStore.setState({
      user: testUser,
      isAuthenticated: true,
      isSessionChecked: true,
    });
    setBookingBusinessTimezone("Asia/Karachi");
  });

  it("shows the Reschedule link only when can_reschedule is true", async () => {
    seedBooking({ id: 100, status: "pending" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    expect(
      await screen.findByRole("link", { name: BOOKING_RESCHEDULE_LINK_LABEL }),
    ).toHaveAttribute("href", "/account/bookings/100/reschedule");
    expect(h1Count()).toBe(1);
  });

  it("hides the Reschedule link when can_reschedule is false", async () => {
    seedBooking({ id: 100, status: "completed" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(
      screen.queryByRole("link", { name: BOOKING_RESCHEDULE_LINK_LABEL }),
    ).toBeNull();
  });

  it("shows both server blocked reasons as separate lines", async () => {
    seedBooking({
      id: 100,
      status: "pending",
      scheduled_slot_start: nearSlotStart(),
      scheduled_slot_end: new Date(
        Date.now() + 2 * 60 * 60 * 1000,
      ).toISOString(),
    });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(
      screen.getByText(
        "Bookings can only be cancelled at least 120 minutes before the scheduled slot.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Bookings can only be rescheduled at least 120 minutes before the scheduled slot.",
      ),
    ).toBeInTheDocument();
  });

  it("collapses two identical blocked reasons into one line", async () => {
    const booking = seedBooking({
      id: 100,
      status: "pending",
      scheduled_slot_start: nearSlotStart(),
      scheduled_slot_end: new Date(
        Date.now() + 2 * 60 * 60 * 1000,
      ).toISOString(),
    });
    const sameReason = "The same server reason.";
    const response: Booking = {
      ...booking,
      can_cancel: false,
      can_reschedule: false,
      cancel_blocked_reason: sameReason,
      reschedule_blocked_reason: sameReason,
    };
    server.use(
      http.get(`${API_URL}/bookings/100`, () =>
        HttpResponse.json({ booking: response }),
      ),
    );

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(screen.getAllByText(sameReason)).toHaveLength(1);
  });

  it("keeps the ?rescheduled=1 banner and announces it once", async () => {
    seedBooking({ id: 100, status: "confirmed" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100?rescheduled=1",
      withAnnouncer: true,
    });

    expect(await screen.findByText(BOOKING_RESCHEDULE_BANNER)).toBeInTheDocument();
    expect(
      await screen.findByText(BOOKING_RESCHEDULE_BANNER_ANNOUNCEMENT),
    ).toBeInTheDocument();
    expect(h1Count()).toBe(1);
  });

  it("does not show the reschedule banner without the query flag", async () => {
    seedBooking({ id: 100, status: "pending" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(screen.queryByText(BOOKING_RESCHEDULE_BANNER)).toBeNull();
  });
});
