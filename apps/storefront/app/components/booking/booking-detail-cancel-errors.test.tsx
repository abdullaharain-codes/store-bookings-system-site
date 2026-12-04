import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAuthStore } from "@ecommerce/api-client";
import { HttpResponse, http } from "msw";
import { API_URL, session, testUser } from "../../test/handlers";
import { seedBooking } from "../../test/handlers-bookings";
import { recordedRequests, server } from "../../test/server";
import { renderWithProviders } from "../../test/utils";
import { BOOKING_CANCEL_GENERIC_ERROR } from "./booking-copy";
import { BookingDetailView } from "./BookingDetailView";

describe("BookingDetailView cancel errors", () => {
  beforeEach(() => {
    session.start();
    useAuthStore.setState({
      user: testUser,
      isAuthenticated: true,
      isSessionChecked: true,
    });
  });

  it("closes the modal and keeps the booking usable after a cancel 500", async () => {
    const user = userEvent.setup();
    seedBooking({ id: 100, status: "pending" });
    server.use(
      http.post(`${API_URL}/bookings/100/cancel`, () =>
        HttpResponse.json({ message: "Server Error" }, { status: 500 }),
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

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(BOOKING_CANCEL_GENERIC_ERROR);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    expect(
      screen.getByRole("heading", { level: 1, name: "Booking details" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cancel booking" }),
    ).toBeInTheDocument();
    expect(
      recordedRequests.filter(
        (request) => request === "POST /api/v1/bookings/100/cancel",
      ),
    ).toHaveLength(1);
  });
});
