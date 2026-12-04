import { useAuthStore, getBookings } from "@ecommerce/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, delay, http } from "msw";
import {
  createMemoryRouter,
  RouterProvider,
  useLocation,
} from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API_URL, callCounts, session, testUser } from "../../test/handlers";
import {
  getLastBookingRescheduleBody,
  seedBooking,
  setAvailabilityService,
  setBookingBusinessTimezone,
  setBookingConflictError,
  setBookingCutoffMinutes,
} from "../../test/handlers-bookings";
import { server } from "../../test/server";
import {
  createTestQueryClient,
  renderWithProviders,
} from "../../test/utils";
import { queryKeys } from "../../hooks/query-keys";
import { formatSlotRange, toUtcSlot } from "../../lib/booking-time";
import RescheduleBookingRoute from "../../routes/account.bookings.$id.reschedule";
import RequireAuth from "../../routes/require-auth";
import {
  BOOKING_DATE_LABEL,
  BOOKING_DETAIL_NOT_FOUND_TITLE,
  BOOKING_RESCHEDULE_BACK_LABEL,
  BOOKING_RESCHEDULE_CONFIRM_LABEL,
  BOOKING_RESCHEDULE_CURRENT_LABEL,
  BOOKING_RESCHEDULE_INTRO,
  BOOKING_RESCHEDULE_SUCCESS_ANNOUNCEMENT,
  BOOKING_RESCHEDULE_TITLE,
  BOOKING_SLOT_CONFLICT_MESSAGE,
} from "./booking-copy";
import { RescheduleBookingView } from "./RescheduleBookingView";

const DATE = "2027-01-15";
const FIRST_SLOT = {
  start: `${DATE}T09:00:00+05:00`,
  end: `${DATE}T10:00:00+05:00`,
};
const OLD_START = "2027-01-10T04:00:00.000Z";
const OLD_END = "2027-01-10T05:00:00.000Z";

function seedReschedulable(id = 100) {
  return seedBooking({
    id,
    scheduled_slot_start: OLD_START,
    scheduled_slot_end: OLD_END,
  });
}

async function chooseDate() {
  fireEvent.change(screen.getByLabelText(BOOKING_DATE_LABEL), {
    target: { value: DATE },
  });
  return screen.findByRole("radio", { name: /9:00 AM - 10:00 AM/ });
}

function h1Count() {
  return document.querySelectorAll("h1").length;
}

function LoginProbe() {
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "";
  return <div data-testid="login-from">{from}</div>;
}

describe("RescheduleBookingView", () => {
  beforeEach(() => {
    session.start();
    useAuthStore.setState({
      user: testUser,
      isAuthenticated: true,
      isSessionChecked: true,
    });
    setBookingBusinessTimezone("Asia/Karachi");
  });

  it("a guest is redirected to /login with the reschedule path as from", async () => {
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isSessionChecked: true,
    });
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: <RequireAuth />,
          children: [
            {
              path: "account/bookings/:id/reschedule",
              element: <RescheduleBookingRoute />,
            },
          ],
        },
        { path: "/login", element: <LoginProbe /> },
      ],
      { initialEntries: ["/account/bookings/100/reschedule"] },
    );

    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
    expect(screen.getByTestId("login-from")).toHaveTextContent(
      "/account/bookings/100/reschedule",
    );
  });

  it("shows the loading state with one h1", async () => {
    const booking = seedReschedulable();
    server.use(
      http.get(`${API_URL}/bookings/100`, async () => {
        await delay(100);
        return HttpResponse.json({ booking });
      }),
    );

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Loading booking",
      }),
    ).toBeInTheDocument();
    expect(h1Count()).toBe(1);
  });

  it("shows the error state and retries", async () => {
    let attempts = 0;
    server.use(
      http.get(`${API_URL}/bookings/100`, () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ message: "Server Error" }, { status: 500 });
        }
        return HttpResponse.json({ booking: seedReschedulable() });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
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
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: BOOKING_RESCHEDULE_TITLE,
      }),
    ).toBeInTheDocument();
  });

  it("renders DetailNotFound with noindex for a 404", async () => {
    server.use(
      http.get(`${API_URL}/bookings/404`, () =>
        HttpResponse.json({ message: "Not Found" }, { status: 404 }),
      ),
    );

    renderWithProviders(<RescheduleBookingView bookingId={404} />, {
      entry: "/account/bookings/404/reschedule",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: BOOKING_DETAIL_NOT_FOUND_TITLE,
      }),
    ).toBeInTheDocument();
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex",
    );
  });

  it("drops the session when the load is 401", async () => {
    server.use(
      http.get(`${API_URL}/bookings/401`, () =>
        HttpResponse.json({ message: "Unauthenticated." }, { status: 401 }),
      ),
    );

    renderWithProviders(<RescheduleBookingView bookingId={401} />, {
      entry: "/account/bookings/401/reschedule",
    });

    await screen.findByRole("heading", {
      level: 1,
      name: "Booking unavailable",
    });
    await waitFor(() =>
      expect(useAuthStore.getState().isAuthenticated).toBe(false),
    );
  });

  it("shows the blocked state with the server reason and a back link", async () => {
    seedBooking({ id: 100, status: "completed" });

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: BOOKING_RESCHEDULE_TITLE,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("A completed booking cannot be rescheduled."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: BOOKING_RESCHEDULE_BACK_LABEL }),
    ).toHaveAttribute("href", "/account/bookings/100");
    expect(screen.queryByLabelText(BOOKING_DATE_LABEL)).toBeNull();
    expect(h1Count()).toBe(1);
  });

  it("renders the booking service slug in SlotPicker and starts with no date", async () => {
    setAvailabilityService({
      id: 1,
      slug: "laptop-screen-repair",
      duration_minutes: 60,
    });
    seedReschedulable();

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: BOOKING_RESCHEDULE_TITLE,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(BOOKING_RESCHEDULE_CURRENT_LABEL),
    ).toBeInTheDocument();
    expect(
      screen.getByText(formatSlotRange(OLD_START, OLD_END, "Asia/Karachi")),
    ).toBeInTheDocument();
    expect(screen.getByText(BOOKING_RESCHEDULE_INTRO)).toBeInTheDocument();
    expect(screen.getByLabelText(BOOKING_DATE_LABEL)).toHaveValue("");
    expect(callCounts.bookingAvailability).toBe(0);

    await chooseDate();
    expect(callCounts.bookingAvailability).toBe(1);
  });

  it("does not reschedule until Confirm is clicked", async () => {
    seedReschedulable();
    const user = userEvent.setup();

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    await screen.findByRole("heading", {
      level: 1,
      name: BOOKING_RESCHEDULE_TITLE,
    });
    const confirm = screen.getByRole("button", {
      name: BOOKING_RESCHEDULE_CONFIRM_LABEL,
    });
    expect(confirm).toBeDisabled();

    await user.click(await chooseDate());
    expect(confirm).toBeEnabled();
    expect(callCounts.bookingReschedule).toBe(0);

    await user.click(confirm);

    await waitFor(() =>
      expect(callCounts.bookingReschedule).toBe(1),
    );
  });

  it("sends the chosen slot as UTC, replaces the new detail cache, invalidates the list and navigates with the banner", async () => {
    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    const invalidatedKeys: unknown[] = [];
    const spy = vi.spyOn(queryClient, "invalidateQueries").mockImplementation(
      (filters) => {
        invalidatedKeys.push(filters?.queryKey);
        return Promise.resolve();
      },
    );
    seedReschedulable();

    const { probe } = renderWithProviders(
      <RescheduleBookingView bookingId={100} />,
      {
        entry: "/account/bookings/100/reschedule",
        queryClient,
        withAnnouncer: true,
      },
    );

    await screen.findByRole("heading", {
      level: 1,
      name: BOOKING_RESCHEDULE_TITLE,
    });
    await user.click(await chooseDate());
    await user.click(
      screen.getByRole("button", { name: BOOKING_RESCHEDULE_CONFIRM_LABEL }),
    );

    await waitFor(() =>
      expect(probe.path).toBe("/account/bookings/101?rescheduled=1"),
    );
    expect(getLastBookingRescheduleBody()).toEqual({
      scheduled_slot_start: toUtcSlot(FIRST_SLOT.start),
      scheduled_slot_end: toUtcSlot(FIRST_SLOT.end),
    });
    expect(queryClient.getQueryData(queryKeys.booking(101))).toMatchObject({
      booking: { id: 101, rescheduled_from_id: 100 },
    });
    expect(invalidatedKeys).toContainEqual(["bookings"]);
    expect(
      await screen.findByText(BOOKING_RESCHEDULE_SUCCESS_ANNOUNCEMENT),
    ).toBeInTheDocument();

    const list = await getBookings();
    const oldBooking = list.bookings.data.find((booking) => booking.id === 100);
    const newBooking = list.bookings.data.find(
      (booking) => booking.rescheduled_from_id === 100,
    );
    expect(oldBooking?.status).toBe("cancelled");
    expect(oldBooking?.cancellation_reason).toBe("rescheduled");
    expect(newBooking?.scheduled_slot_start).toBe(
      toUtcSlot(FIRST_SLOT.start),
    );
    spy.mockRestore();
  });

  it("sends exactly one reschedule request on a rapid double click", async () => {
    seedReschedulable();

    const { probe } = renderWithProviders(
      <RescheduleBookingView bookingId={100} />,
      { entry: "/account/bookings/100/reschedule" },
    );

    await screen.findByRole("heading", {
      level: 1,
      name: BOOKING_RESCHEDULE_TITLE,
    });
    fireEvent.click(await chooseDate());
    const confirm = screen.getByRole("button", {
      name: BOOKING_RESCHEDULE_CONFIRM_LABEL,
    });
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(probe.path).toBe("/account/bookings/101?rescheduled=1"),
    );
    expect(callCounts.bookingReschedule).toBe(1);
  });

  it("shows one alert, clears the slot, refetches availability and the booking after a 422 slot conflict", async () => {
    const user = userEvent.setup();
    seedReschedulable();

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    await screen.findByRole("heading", {
      level: 1,
      name: BOOKING_RESCHEDULE_TITLE,
    });
    await user.click(await chooseDate());
    const availabilityAfterDate = callCounts.bookingAvailability;
    setBookingConflictError(true);
    await user.click(
      screen.getByRole("button", { name: BOOKING_RESCHEDULE_CONFIRM_LABEL }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(BOOKING_SLOT_CONFLICT_MESSAGE);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    await waitFor(() =>
      expect(callCounts.bookingAvailability).toBeGreaterThan(
        availabilityAfterDate,
      ),
    );
    await waitFor(() => expect(callCounts.bookingShow).toBeGreaterThan(1));
    const radio = await screen.findByRole("radio", {
      name: /9:00 AM - 10:00 AM/,
    });
    expect(radio).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: BOOKING_RESCHEDULE_CONFIRM_LABEL }),
    ).toBeDisabled();
  });

  it("keeps the server cutoff alert visible when the booking refetch becomes blocked", async () => {
    const user = userEvent.setup();
    seedReschedulable();

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    await screen.findByRole("heading", {
      level: 1,
      name: BOOKING_RESCHEDULE_TITLE,
    });
    await user.click(await chooseDate());
    setBookingCutoffMinutes(60 * 24 * 365);
    await user.click(
      screen.getByRole("button", { name: BOOKING_RESCHEDULE_CONFIRM_LABEL }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      /Bookings can only be rescheduled at least \d+ minutes before the scheduled slot\./,
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    await waitFor(() => expect(callCounts.bookingShow).toBeGreaterThan(1));
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: BOOKING_RESCHEDULE_TITLE,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: BOOKING_RESCHEDULE_BACK_LABEL }),
    ).toBeInTheDocument();
  });

  it("rejects the current slot with the server same-slot message", async () => {
    const user = userEvent.setup();
    seedBooking({
      id: 100,
      scheduled_slot_start: toUtcSlot(FIRST_SLOT.start),
      scheduled_slot_end: toUtcSlot(FIRST_SLOT.end),
    });

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    await screen.findByRole("heading", {
      level: 1,
      name: BOOKING_RESCHEDULE_TITLE,
    });
    await user.click(await chooseDate());
    await user.click(
      screen.getByRole("button", { name: BOOKING_RESCHEDULE_CONFIRM_LABEL }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "The new booking slot must be different from the current slot.",
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    await waitFor(() => expect(callCounts.bookingShow).toBeGreaterThan(1));
    expect(
      screen.getByRole("radio", { name: /9:00 AM - 10:00 AM/ }),
    ).not.toBeChecked();
  });

  it("shows DetailNotFound when the reschedule request 404s", async () => {
    const user = userEvent.setup();
    seedReschedulable();
    server.use(
      http.post(`${API_URL}/bookings/100/reschedule`, () =>
        HttpResponse.json({ message: "Not Found" }, { status: 404 }),
      ),
    );

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    await screen.findByRole("heading", {
      level: 1,
      name: BOOKING_RESCHEDULE_TITLE,
    });
    await user.click(await chooseDate());
    await user.click(
      screen.getByRole("button", { name: BOOKING_RESCHEDULE_CONFIRM_LABEL }),
    );

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: BOOKING_DETAIL_NOT_FOUND_TITLE,
      }),
    ).toBeInTheDocument();
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex",
    );
  });

  it("drops the session when the reschedule request 401s", async () => {
    const user = userEvent.setup();
    seedReschedulable();
    server.use(
      http.post(`${API_URL}/bookings/100/reschedule`, () =>
        HttpResponse.json({ message: "Unauthenticated." }, { status: 401 }),
      ),
    );

    renderWithProviders(<RescheduleBookingView bookingId={100} />, {
      entry: "/account/bookings/100/reschedule",
    });

    await screen.findByRole("heading", {
      level: 1,
      name: BOOKING_RESCHEDULE_TITLE,
    });
    await user.click(await chooseDate());
    await user.click(
      screen.getByRole("button", { name: BOOKING_RESCHEDULE_CONFIRM_LABEL }),
    );

    await waitFor(() =>
      expect(useAuthStore.getState().isAuthenticated).toBe(false),
    );
  });
});
