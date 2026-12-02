import { useAuthStore, type Booking, type BookingStatus } from "@ecommerce/api-client";
import { formatPriceRange } from "@ecommerce/ui";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API_URL, callCounts, session, testUser } from "../../test/handlers";
import {
  seedBooking,
  setBookingBusinessTimezone,
  setBookingCancelCutoffError,
} from "../../test/handlers-bookings";
import { server } from "../../test/server";
import {
  createTestQueryClient,
  renderWithProviders,
} from "../../test/utils";
import { BookingDetailView } from "./BookingDetailView";

function h1Count() {
  return document.querySelectorAll("h1").length;
}

function seed(
  id = 100,
  overrides: Partial<Booking> = {},
) {
  return seedBooking({
    id,
    ...overrides,
  });
}

function nearSlotStart() {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString();
}

describe("BookingDetailView detail and cancel", () => {
  beforeEach(() => {
    session.start();
    useAuthStore.setState({
      user: testUser,
      isAuthenticated: true,
      isSessionChecked: true,
    });
  });

  it("renders the full appointment, service, device, address and map sections", async () => {
    setBookingBusinessTimezone("Asia/Dubai");
    seed(100, {
      scheduled_slot_start: "2027-01-15T04:00:00.000000Z",
      scheduled_slot_end: "2027-01-15T05:00:00.000000Z",
    });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Booking details" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Booking details | TechFix");
    expect(h1Count()).toBe(1);
    expect(
      screen.getByRole("link", { name: "Back to bookings" }),
    ).toHaveAttribute("href", "/account/bookings");

    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(
      screen.getByText("Fri, 15 Jan 2027, 8:00 AM - 9:00 AM"),
    ).toBeInTheDocument();
    expect(screen.getByText("AC Repair")).toBeInTheDocument();
    expect(
      screen.getByText(formatPriceRange("1500.00", "3500.00")),
    ).toBeInTheDocument();
    expect(screen.getByText("60 min")).toBeInTheDocument();
    expect(screen.getByText("Hardware")).toBeInTheDocument();
    expect(screen.getByText("Laptop")).toBeInTheDocument();
    expect(screen.getByText("Dell")).toBeInTheDocument();
    expect(screen.getByText("XPS 13")).toBeInTheDocument();
    expect(
      screen.getByText("The screen flickers after startup."),
    ).toBeInTheDocument();
    expect(screen.getByText("Ali Khan")).toBeInTheDocument();
    expect(screen.getByText("03001234567")).toBeInTheDocument();
    expect(screen.getByText("12 Mall Road")).toBeInTheDocument();
    expect(screen.getByText("Gulberg III")).toBeInTheDocument();
    expect(screen.getByText("Lahore")).toBeInTheDocument();
    expect(screen.getByText("54000")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open in Google Maps" }),
    ).toHaveAttribute("href", "https://www.google.com/maps/place/Lahore");
    expect(
      screen.getByRole("region", { name: "Appointment" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Service" })).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Device & problem" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Service address" }),
    ).toBeInTheDocument();
  });

  it("shows final_price only when the booking is completed and the value exists", async () => {
    seed(100, { status: "completed", final_price: "9500.50" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Booking details" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByText("Rs. 9,500.50")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel booking" }),
    ).toBeNull();
  });

  it("does not show final_price for a non-completed booking", async () => {
    seed(100, { status: "pending", final_price: "9999.99" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(screen.queryByText("Rs. 9,999.99")).toBeNull();
    expect(screen.queryByText("Final price")).toBeNull();
  });

  it("shows the cancel button only when the server says can_cancel is true", async () => {
    seed(100, { status: "pending" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    expect(
      await screen.findByRole("button", { name: "Cancel booking" }),
    ).toBeInTheDocument();
  });

  it.each<BookingStatus>(["pending", "confirmed"])(
    "shows the server blocked reason and no cancel button for %s inside the cutoff",
    async (status) => {
      seed(100, {
        status,
        scheduled_slot_start: nearSlotStart(),
        scheduled_slot_end: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      });

      renderWithProviders(<BookingDetailView bookingId={100} />, {
        entry: "/account/bookings/100",
      });

      expect(
        await screen.findByRole("heading", {
          level: 1,
          name: "Booking details",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Bookings can only be cancelled at least 120 minutes before the scheduled slot.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Cancel booking" }),
      ).toBeNull();
    },
  );

  it.each<BookingStatus>(["completed", "cancelled", "technician_on_the_way"])(
    "hides both the cancel button and blocked reason for %s",
    async (status) => {
      seed(100, { status });

      renderWithProviders(<BookingDetailView bookingId={100} />, {
        entry: "/account/bookings/100",
      });

      await screen.findByRole("heading", { level: 1, name: "Booking details" });
      expect(
        screen.queryByRole("button", { name: "Cancel booking" }),
      ).toBeNull();
      expect(
        screen.queryByText(/Bookings can only be cancelled at least/),
      ).toBeNull();
    },
  );

  it("opens the confirm dialog and Keep booking closes it without a request", async () => {
    const user = userEvent.setup();
    seed(100, { status: "pending" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await user.click(
      await screen.findByRole("button", { name: "Cancel booking" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Cancel booking?" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Keep booking" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(callCounts.bookingCancel).toBe(0);
  });

  it("cancels, replaces the detail cache, invalidates the list and announces", async () => {
    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    const invalidatedKeys: unknown[] = [];
    const spy = vi.spyOn(queryClient, "invalidateQueries").mockImplementation(
      (filters) => {
        invalidatedKeys.push(filters?.queryKey);
        return Promise.resolve();
      },
    );
    seed(100, { status: "pending" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
      queryClient,
      withAnnouncer: true,
    });

    await user.click(
      await screen.findByRole("button", { name: "Cancel booking" }),
    );
    const confirmButtons = await screen.findAllByRole("button", {
      name: "Cancel booking",
    });
    await user.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() =>
      expect(screen.getByText("Cancelled")).toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("button", { name: "Cancel booking" }),
    ).toBeNull();
    expect(await screen.findByText("Booking cancelled")).toBeInTheDocument();
    expect(invalidatedKeys).toContainEqual(["bookings"]);
    expect(callCounts.bookingCancel).toBe(1);
    spy.mockRestore();
  });

  it("sends exactly one cancel request on a rapid double click", async () => {
    const user = userEvent.setup();
    seed(100, { status: "pending" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await user.click(
      await screen.findByRole("button", { name: "Cancel booking" }),
    );
    const confirmButtons = await screen.findAllByRole("button", {
      name: "Cancel booking",
    });
    const confirm = confirmButtons[confirmButtons.length - 1];
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(screen.getByText("Cancelled")).toBeInTheDocument(),
    );
    expect(callCounts.bookingCancel).toBe(1);
  });

  it("shows the server 422 message in one alert, closes the modal and refetches", async () => {
    const user = userEvent.setup();
    setBookingCancelCutoffError(true);
    seed(100, { status: "pending" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await user.click(
      await screen.findByRole("button", { name: "Cancel booking" }),
    );
    const confirmButtons = await screen.findAllByRole("button", {
      name: "Cancel booking",
    });
    await user.click(confirmButtons[confirmButtons.length - 1]);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Bookings can only be cancelled at least 120 minutes before the scheduled slot.",
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(callCounts.bookingShow).toBeGreaterThan(1));
  });

  it("shows DetailNotFound when the cancel request 404s", async () => {
    const user = userEvent.setup();
    seed(100, { status: "pending" });
    server.use(
      http.post(`${API_URL}/bookings/:id/cancel`, () =>
        HttpResponse.json({ message: "Not Found" }, { status: 404 }),
      ),
    );

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await user.click(
      await screen.findByRole("button", { name: "Cancel booking" }),
    );
    const confirmButtons = await screen.findAllByRole("button", {
      name: "Cancel booking",
    });
    await user.click(confirmButtons[confirmButtons.length - 1]);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Booking not found",
      }),
    ).toBeInTheDocument();
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex",
    );
  });

  it("drops the session when the cancel request 401s", async () => {
    const user = userEvent.setup();
    seed(100, { status: "pending" });
    server.use(
      http.post(`${API_URL}/bookings/:id/cancel`, () =>
        HttpResponse.json({ message: "Unauthenticated." }, { status: 401 }),
      ),
    );

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await user.click(
      await screen.findByRole("button", { name: "Cancel booking" }),
    );
    const confirmButtons = await screen.findAllByRole("button", {
      name: "Cancel booking",
    });
    await user.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() =>
      expect(useAuthStore.getState().isAuthenticated).toBe(false),
    );
    expect(useAuthStore.getState().user).toBeNull();
  });

  it.each([
    ["customer", "Cancelled by you"],
    ["admin", "Cancelled by support"],
  ] as const)("renders the %s cancellation reason label", async (reason, label) => {
    seed(100, {
      status: "cancelled",
      cancellation_reason: reason,
    });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Cancellation" }),
    ).toBeInTheDocument();
  });

  it("renders a rescheduled cancellation note and a link to the previous booking", async () => {
    seed(100, {
      status: "cancelled",
      cancellation_reason: "rescheduled",
      cancellation_note: "Moved to a new slot.",
      rescheduled_from_id: 55,
    });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(screen.getByText("Rescheduled")).toBeInTheDocument();
    expect(screen.getByText("Moved to a new slot.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Rescheduled from booking #55" }),
    ).toHaveAttribute("href", "/account/bookings/55");
  });

  it("never renders customer_gender or technician_id", async () => {
    seed(100, {
      customer_gender: "female",
      technician_id: 987654,
    });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(screen.queryByText("female")).toBeNull();
    expect(screen.queryByText("987654")).toBeNull();
  });

  it("keeps the ?booked=1 banner and announces confirmed once", async () => {
    seed(100, { status: "confirmed" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100?booked=1",
      withAnnouncer: true,
    });

    expect(
      await screen.findByText(
        "Your booking is confirmed. We will contact you before the visit.",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Booking confirmed. Your booking reference is ready."),
    ).toBeInTheDocument();
    expect(h1Count()).toBe(1);
  });

  it("renders the address region without a map link when the URL is not allowed", async () => {
    seed(100, { map_link: "https://evil.example/maps/place/Lahore" });

    renderWithProviders(<BookingDetailView bookingId={100} />, {
      entry: "/account/bookings/100",
    });

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(
      screen.queryByRole("link", { name: "Open in Google Maps" }),
    ).toBeNull();
    expect(screen.getByText("12 Mall Road")).toBeInTheDocument();
  });

  it("keeps exactly one h1 in the populated and cancelled states", async () => {
    seed(100, { status: "pending" });

    const { unmount } = renderWithProviders(
      <BookingDetailView bookingId={100} />,
      { entry: "/account/bookings/100" },
    );

    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(h1Count()).toBe(1);
    unmount();

    seed(101, { status: "cancelled" });
    renderWithProviders(<BookingDetailView bookingId={101} />, {
      entry: "/account/bookings/101",
    });
    await screen.findByRole("heading", { level: 1, name: "Booking details" });
    expect(h1Count()).toBe(1);
  });

  it("renders the shared 404 heading with no duplicated h1", async () => {
    server.use(
      http.get(`${API_URL}/bookings/404`, () =>
        HttpResponse.json({ message: "Not Found" }, { status: 404 }),
      ),
    );

    renderWithProviders(<BookingDetailView bookingId={404} />, {
      entry: "/account/bookings/404",
    });

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Booking not found",
    });
    expect(heading).toBeInTheDocument();
    expect(h1Count()).toBe(1);
    expect(
      within(document.body).queryByRole("heading", {
        level: 1,
        name: "Booking details",
      }),
    ).toBeNull();
  });
});
