import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { useAuthStore, type Booking } from "@ecommerce/api-client";
import { API_URL, session, testUser } from "../../test/handlers";
import { server } from "../../test/server";
import { renderWithProviders } from "../../test/utils";
import { BookingDetailView } from "./BookingDetailView";

const BOOKING: Booking = {
  id: 100,
  user_id: 7,
  service_id: 1,
  address_id: 1,
  scheduled_slot_start: "2027-01-15T04:00:00.000000Z",
  scheduled_slot_end: "2027-01-15T05:00:00.000000Z",
  status: "pending",
  problem_description: "The screen flickers after startup.",
  issue_type: "hardware",
  device_type: "laptop",
  brand: "Dell",
  model: "XPS 13",
  recipient_name: "Ali Khan",
  phone: "03001234567",
  address_line_1: "12 Mall Road",
  address_line_2: "Gulberg III",
  city: "Lahore",
  postal_code: "54000",
  map_link: "https://www.google.com/maps/place/Lahore",
  customer_gender: "male",
  can_cancel: true,
  can_reschedule: true,
  cancel_blocked_reason: null,
  reschedule_blocked_reason: null,
  business_timezone: "Asia/Karachi",
  service: {
    id: 1,
    name: "Laptop Screen Repair",
    slug: "laptop-screen-repair",
    description: null,
    price_min: "2500.00",
    price_max: "8000.00",
    duration_minutes: 90,
    is_published: true,
    created_at: "2026-11-23T10:00:00.000000Z",
    updated_at: "2026-11-23T10:00:00.000000Z",
  },
};

function respondWith(booking: Booking) {
  server.use(
    http.get(`${API_URL}/bookings/${booking.id}`, () =>
      HttpResponse.json({ booking }),
    ),
  );
}

describe("BookingDetailView", () => {
  beforeEach(() => {
    session.start();
    useAuthStore.setState({
      user: testUser,
      isAuthenticated: true,
      isSessionChecked: true,
    });
    respondWith(BOOKING);
  });

  it("shows the status, business-time slot, address snapshot and safe map link", async () => {
    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Booking details" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Booking details | TechFix");
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(
      screen.getByText("Fri, 15 Jan 2027, 9:00 AM - 10:00 AM"),
    ).toBeInTheDocument();
    expect(screen.getByText("Ali Khan")).toBeInTheDocument();
    expect(screen.getByText("12 Mall Road")).toBeInTheDocument();
    expect(screen.getByText("Gulberg III")).toBeInTheDocument();
    expect(screen.getByText("Lahore")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open in Google Maps" }),
    ).toHaveAttribute("href", BOOKING.map_link);
  });

  it("never renders a link whose map URL is not on the allow-list", async () => {
    respondWith({
      ...BOOKING,
      map_link: "https://evil.example/maps/place/Lahore",
    });
    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(
      screen.queryByRole("link", { name: "Open in Google Maps" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("12 Mall Road")).toBeInTheDocument();
  });

  it("renders the shared 404 state with noindex for an unknown booking", async () => {
    server.use(
      http.get(`${API_URL}/bookings/404`, () =>
        HttpResponse.json({ message: "Not Found" }, { status: 404 }),
      ),
    );
    renderWithProviders(<BookingDetailView bookingId={404} />, {
      entry: "/account/bookings/404",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Booking not found",
      }),
    ).toBeInTheDocument();
    expect(
      document.querySelector('meta[name="robots"]'),
    ).toHaveAttribute("content", "noindex");
  });

  it("treats a non-numeric id as not found immediately", async () => {
    renderWithProviders(<BookingDetailView bookingId={Number.NaN} />, {
      entry: "/account/bookings/not-a-number",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Booking not found",
      }),
    ).toBeInTheDocument();
  });

  it("renders the error state with exactly one h1 and retries", async () => {
    server.use(
      http.get(`${API_URL}/bookings/500`, () =>
        HttpResponse.json({ message: "Server Error" }, { status: 500 }),
      ),
    );
    renderWithProviders(<BookingDetailView bookingId={500} />, {
      entry: "/account/bookings/500",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Booking unavailable",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't load this booking. Please try again.",
    );
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("drops the session on a 401 so the require-auth guard can redirect", async () => {
    server.use(
      http.get(`${API_URL}/bookings/401`, () =>
        HttpResponse.json({ message: "Unauthenticated." }, { status: 401 }),
      ),
    );
    renderWithProviders(<BookingDetailView bookingId={401} />, {
      entry: "/account/bookings/401",
    });

    await screen.findByRole("heading", {
      level: 1,
      name: "Booking unavailable",
    });
    await waitFor(() =>
      expect(useAuthStore.getState().isAuthenticated).toBe(false),
    );
  });
});
