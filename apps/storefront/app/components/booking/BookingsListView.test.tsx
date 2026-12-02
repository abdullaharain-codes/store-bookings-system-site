import {
  useAuthStore,
  type Booking,
  type BookingServiceSummary,
  type BookingStatus,
} from "@ecommerce/api-client";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import {
  createMemoryRouter,
  RouterProvider,
  useLocation,
} from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API_URL, session } from "../../test/handlers";
import {
  seedBooking,
  setBookingBusinessTimezone,
} from "../../test/handlers-bookings";
import { server } from "../../test/server";
import {
  createTestQueryClient,
  renderWithProviders,
} from "../../test/utils";
import { queryKeys } from "../../hooks/query-keys";
import AccountBookingsRoute from "../../routes/account.bookings._index";
import RequireAuth from "../../routes/require-auth";
import { BookingsListView } from "./BookingsListView";

const handleExpiredSessionMock = vi.hoisted(() => vi.fn());

vi.mock("../../lib/handle-expired-session", () => ({
  handleExpiredSession: handleExpiredSessionMock,
}));

const BOOKINGS_URL = `${API_URL}/bookings`;

function signIn() {
  useAuthStore.setState({
    user: {
      id: 7,
      name: "Ada Lovelace",
      email: "ada@example.test",
      role: { id: 2, name: "Customer", slug: "customer" },
    },
    isAuthenticated: true,
    isSessionChecked: true,
  });
}

function h1Count() {
  return document.querySelectorAll("h1").length;
}

function serviceSummary(name: string): BookingServiceSummary {
  return {
    id: 1,
    name,
    slug: name.toLowerCase().replace(/\s+/g, "-"),
    description: null,
    price_min: "0.00",
    price_max: "0.00",
    duration_minutes: 60,
    is_published: true,
    created_at: "2026-01-01T00:00:00.000000Z",
    updated_at: "2026-01-01T00:00:00.000000Z",
  };
}

function seedWithCreatedAt(
  id: number,
  createdAt: string,
  overrides: Partial<Booking> = {},
) {
  return seedBooking({
    id,
    created_at: createdAt,
    updated_at: createdAt,
    service: serviceSummary(`Service ${id}`),
    ...overrides,
  });
}

function seedFirstPageOfSixteen() {
  for (let id = 1; id <= 16; id += 1) {
    seedWithCreatedAt(
      id,
      new Date(Date.UTC(2026, 0, id, 12)).toISOString(),
    );
  }
}

function rowForService(name: string): HTMLElement {
  const cell = screen.getByText(name, { exact: true });
  const row = cell.closest("tr");
  if (!row) throw new Error(`No table row for ${name}`);
  return row;
}

function LoginProbe() {
  const location = useLocation();
  const from =
    (location.state as { from?: string } | null)?.from ?? "none";
  return (
    <>
      <h1>Sign in</h1>
      <p data-testid="login-from">{from}</p>
    </>
  );
}

describe("BookingsListView", () => {
  beforeEach(() => {
    signIn();
    session.start();
    handleExpiredSessionMock.mockReset();
  });

  it("renders newest-first rows with the service, business-time slot and detail link", async () => {
    seedWithCreatedAt(1, "2026-01-01T12:00:00.000Z", {
      service: serviceSummary("Oldest service"),
    });
    seedWithCreatedAt(2, "2026-03-01T12:00:00.000Z", {
      service: serviceSummary("Newest service"),
    });
    seedWithCreatedAt(3, "2026-02-01T12:00:00.000Z", {
      service: serviceSummary("Middle service"),
    });

    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "My bookings" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("My bookings | TechFix");
    expect(h1Count()).toBe(1);

    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getByText("Newest service")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Middle service")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Oldest service")).toBeInTheDocument();
    expect(
      within(rows[0]).getByRole("link", { name: "View details" }),
    ).toHaveAttribute("href", "/account/bookings/2");
  });

  it("shows 15 rows on page 1 and follows Pagination to page 2", async () => {
    const user = userEvent.setup();
    seedFirstPageOfSixteen();

    const { probe } = renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "My bookings" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "View details" })).toHaveLength(
      15,
    );
    expect(screen.queryByText("Service 1", { exact: true })).toBeNull();
    expect(
      screen.getByRole("navigation", { name: "Booking pages" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Page 2" }));

    await waitFor(() => {
      expect(probe.path).toBe("/account/bookings?page=2");
    });
    expect(
      await screen.findByText("Service 1", { exact: true }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: "View details" })).toHaveLength(
        1,
      );
    });
  });

  it("reads ?page=2 and shows the remaining row", async () => {
    seedFirstPageOfSixteen();

    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings?page=2",
    });

    expect(
      await screen.findByText("Service 1", { exact: true }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "View details" })).toHaveLength(
      1,
    );
    expect(h1Count()).toBe(1);
  });

  it("redirects an out-of-range ?page= to the last page", async () => {
    seedFirstPageOfSixteen();

    const { probe } = renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings?page=99",
    });

    await waitFor(() => {
      expect(probe.path).toBe("/account/bookings?page=2");
    });
  });

  it("renders the right badge text for every booking status", async () => {
    const cases: Array<[BookingStatus, string]> = [
      ["pending", "Pending"],
      ["confirmed", "Confirmed"],
      ["technician_on_the_way", "Technician on the way"],
      ["completed", "Completed"],
      ["cancelled", "Cancelled"],
    ];
    cases.forEach(([status], index) => {
      seedWithCreatedAt(index + 1, new Date(Date.UTC(2026, 0, index + 1, 12)).toISOString(), {
        status,
        service: serviceSummary(`Status ${status}`),
      });
    });

    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    await screen.findByRole("heading", { level: 1, name: "My bookings" });
    for (const [, label] of cases) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(h1Count()).toBe(1);
  });

  it("shows Rescheduled only for a cancelled booking rescheduled from another slot", async () => {
    seedWithCreatedAt(1, "2026-02-01T12:00:00.000Z", {
      status: "cancelled",
      cancellation_reason: "rescheduled",
      service: serviceSummary("Rescheduled service"),
    });
    seedWithCreatedAt(2, "2026-01-01T12:00:00.000Z", {
      status: "cancelled",
      cancellation_reason: "customer",
      service: serviceSummary("Plain cancelled service"),
    });

    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    await screen.findByRole("heading", { level: 1, name: "My bookings" });
    expect(screen.getAllByText("Cancelled")).toHaveLength(2);
    expect(screen.getAllByText("Rescheduled")).toHaveLength(1);
    expect(
      within(rowForService("Rescheduled service")).getByText("Rescheduled"),
    ).toBeInTheDocument();
    expect(
      within(rowForService("Plain cancelled service")).queryByText(
        "Rescheduled",
      ),
    ).toBeNull();
    expect(h1Count()).toBe(1);
  });

  it("formats the slot in the booking business timezone, not Asia/Karachi", async () => {
    setBookingBusinessTimezone("Asia/Dubai");
    seedBooking({
      id: 100,
      scheduled_slot_start: "2027-01-15T04:00:00.000000Z",
      scheduled_slot_end: "2027-01-15T05:00:00.000000Z",
      business_timezone: "Asia/Dubai",
      service: serviceSummary("Dubai service"),
    });

    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    expect(
      await screen.findByText("Fri, 15 Jan 2027, 8:00 AM - 9:00 AM"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Fri, 15 Jan 2027, 9:00 AM - 10:00 AM")).toBeNull();
    expect(
      screen.getByRole("link", { name: "View details" }),
    ).toHaveAttribute("href", "/account/bookings/100");
    expect(h1Count()).toBe(1);
  });

  it("renders an empty state linking to /booking when there are no bookings", async () => {
    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "No bookings yet" }),
    ).toBeInTheDocument();
    expect(h1Count()).toBe(1);
    expect(
      screen.getByRole("link", { name: "Book a service" }),
    ).toHaveAttribute("href", "/booking");
  });

  it("renders a loading state with exactly one h1", async () => {
    seedWithCreatedAt(1, "2026-01-01T12:00:00.000Z");

    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(h1Count()).toBe(1);
    await screen.findByRole("heading", { level: 1, name: "My bookings" });
  });

  it("renders an error state with one h1 and retries the list", async () => {
    const user = userEvent.setup();
    seedWithCreatedAt(1, "2026-01-01T12:00:00.000Z", {
      service: serviceSummary("After retry"),
    });
    server.use(
      http.get(BOOKINGS_URL, () =>
        HttpResponse.json({ message: "boom" }, { status: 500 }),
      ),
    );

    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Bookings unavailable",
      }),
    ).toBeInTheDocument();
    expect(h1Count()).toBe(1);
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();

    server.resetHandlers();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByText("After retry", { exact: true }),
    ).toBeInTheDocument();
  });

  it("drops the session through handleExpiredSession on a 401", async () => {
    seedWithCreatedAt(1, "2026-01-01T12:00:00.000Z");
    server.use(
      http.get(BOOKINGS_URL, () =>
        HttpResponse.json({ message: "Unauthenticated." }, { status: 401 }),
      ),
    );

    renderWithProviders(<BookingsListView />, {
      entry: "/account/bookings",
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Bookings unavailable",
      }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(handleExpiredSessionMock).toHaveBeenCalledTimes(1),
    );
    expect(h1Count()).toBe(1);
  });

  it("keeps the paginated list under the ['bookings'] family for invalidation", async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(queryKeys.bookingsPage(2), {
      bookings: { data: [] },
    });

    await queryClient.invalidateQueries({ queryKey: queryKeys.bookings });

    expect(
      queryClient.getQueryState(queryKeys.bookingsPage(2))?.isInvalidated,
    ).toBe(true);
  });

  it("a guest hitting /account/bookings?page=2 is redirected to /login with from", async () => {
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
              path: "account/bookings",
              element: <AccountBookingsRoute />,
            },
          ],
        },
        { path: "/login", element: <LoginProbe /> },
      ],
      { initialEntries: ["/account/bookings?page=2"] },
    );

    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
    expect(screen.getByTestId("login-from")).toHaveTextContent(
      "/account/bookings?page=2",
    );
  });
});
