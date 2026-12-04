import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { API_URL } from "../../test/handlers";
import { server } from "../../test/server";
import { renderWithProviders } from "../../test/utils";
import {
  BOOKING_AVAILABILITY_ERROR_MESSAGE,
  BOOKING_AVAILABILITY_ERROR_TITLE,
  BOOKING_AVAILABILITY_LOADING_LABEL,
  BOOKING_AVAILABILITY_RETRY_LABEL,
  BOOKING_DATE_LABEL,
  BOOKING_DATE_REQUIRED,
  BOOKING_NEXT_AVAILABLE_LABEL,
  BOOKING_NO_SLOTS_MESSAGE,
  BOOKING_SCHEDULE_INTRO,
  BOOKING_SLOT_REQUIRED,
  BOOKING_USE_NEXT_SLOT_LABEL,
} from "./booking-copy";
import { SlotPicker } from "./SlotPicker";

const SERVICE_SLUG = "ac-repair";
const DATE = "2027-01-15";
const TIMEZONE = "Asia/Karachi";
const FIRST_SLOT = {
  start: `${DATE}T09:00:00+05:00`,
  end: `${DATE}T10:00:00+05:00`,
};
const NEAREST_SLOT = {
  start: "2027-01-16T09:00:00+05:00",
  end: "2027-01-16T10:00:00+05:00",
};

function availabilityPayload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    service: {
      id: 1,
      slug: SERVICE_SLUG,
      duration_minutes: 60,
    },
    date: DATE,
    timezone: TIMEZONE,
    slots: [FIRST_SLOT],
    ...overrides,
  };
}

function setup(
  overrides: Partial<Parameters<typeof SlotPicker>[0]> = {},
) {
  const onDateChange = vi.fn();
  const onSlotSelect = vi.fn();
  const onNearestSelect = vi.fn();
  const onTimezoneResolved = vi.fn();
  const props = {
    serviceSlug: SERVICE_SLUG,
    date: DATE,
    timezone: TIMEZONE,
    selectedSlot: null,
    onDateChange,
    onSlotSelect,
    onNearestSelect,
    onTimezoneResolved,
    ...overrides,
  };

  renderWithProviders(<SlotPicker {...props} />, { entry: "/booking" });
  return props;
}

const availabilityUrl = `${API_URL}/services/${SERVICE_SLUG}/availability`;

describe("SlotPicker", () => {
  it("shows the loading state while the availability query is pending", async () => {
    server.use(
      http.get(availabilityUrl, async ({ request }) => {
        await delay(100);
        const url = new URL(request.url);
        return HttpResponse.json(
          availabilityPayload({ date: url.searchParams.get("date") ?? DATE }),
        );
      }),
    );

    setup();

    expect(
      await screen.findByRole("status", {
        name: BOOKING_AVAILABILITY_LOADING_LABEL,
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("radio", { name: /9:00 AM - 10:00 AM/ }),
    ).toBeInTheDocument();
  });

  it("renders the day's slots with the response timezone", async () => {
    setup();

    expect(
      await screen.findByRole("radio", {
        name: /Fri, 15 Jan 2027, 9:00 AM - 10:00 AM/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /10:15 AM - 11:15 AM/ }),
    ).toBeInTheDocument();
  });

  it("shows the empty-day message when the response has no slots", async () => {
    server.use(
      http.get(availabilityUrl, () =>
        HttpResponse.json(availabilityPayload({ slots: [] })),
      ),
    );

    setup();

    expect(
      await screen.findByText(BOOKING_NO_SLOTS_MESSAGE),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: BOOKING_NEXT_AVAILABLE_LABEL }),
    ).toBeInTheDocument();
  });

  it("shows the error state and retries the availability query", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    server.use(
      http.get(availabilityUrl, () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json(
            { message: "Availability service failed." },
            { status: 500 },
          );
        }
        return HttpResponse.json(availabilityPayload());
      }),
    );

    setup();

    expect(
      await screen.findByText(BOOKING_AVAILABILITY_ERROR_TITLE),
    ).toBeInTheDocument();
    expect(
      screen.getByText(BOOKING_AVAILABILITY_ERROR_MESSAGE),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: BOOKING_AVAILABILITY_RETRY_LABEL }),
    );

    expect(
      await screen.findByRole("radio", { name: /9:00 AM - 10:00 AM/ }),
    ).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it("calls onSlotSelect with the slot and response timezone", async () => {
    const user = userEvent.setup();
    const { onSlotSelect } = setup();

    await user.click(
      await screen.findByRole("radio", { name: /9:00 AM - 10:00 AM/ }),
    );

    expect(onSlotSelect).toHaveBeenCalledWith(FIRST_SLOT, TIMEZONE);
  });

  it("fetches the nearest slot and calls onNearestSelect atomically", async () => {
    const user = userEvent.setup();
    server.use(
      http.get(availabilityUrl, ({ request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get("mode");
        const payload = availabilityPayload({
          date: url.searchParams.get("date") ?? DATE,
          slots: [],
        });
        if (mode === "nearest") {
          return HttpResponse.json({ ...payload, nearest_slot: NEAREST_SLOT });
        }
        return HttpResponse.json(payload);
      }),
    );

    const { onNearestSelect } = setup();

    expect(
      await screen.findByText(BOOKING_NO_SLOTS_MESSAGE),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: BOOKING_NEXT_AVAILABLE_LABEL }),
    );
    expect(
      await screen.findByText("Sat, 16 Jan 2027, 9:00 AM - 10:00 AM"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: BOOKING_USE_NEXT_SLOT_LABEL }),
    );

    expect(onNearestSelect).toHaveBeenCalledWith({
      date: "2027-01-16",
      slot: NEAREST_SLOT,
      timezone: TIMEZONE,
    });
  });

  it("calls onDateChange with the chosen date", () => {
    const { onDateChange } = setup({ date: "" });

    fireEvent.change(screen.getByLabelText(BOOKING_DATE_LABEL), {
      target: { value: "2027-02-01" },
    });

    expect(onDateChange).toHaveBeenCalledWith("2027-02-01");
  });

  it("renders slotError in a role=alert", () => {
    setup({ slotError: BOOKING_SLOT_REQUIRED });

    expect(screen.getByRole("alert")).toHaveTextContent(BOOKING_SLOT_REQUIRED);
  });

  it("passes dateError to the date input", () => {
    setup({ dateError: BOOKING_DATE_REQUIRED });

    expect(screen.getByLabelText(BOOKING_DATE_LABEL)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(BOOKING_DATE_REQUIRED);
  });

  it("marks selectedSlot as checked", async () => {
    setup({ selectedSlot: FIRST_SLOT });

    expect(
      await screen.findByRole("radio", { name: /9:00 AM - 10:00 AM/ }),
    ).toBeChecked();
  });

  it("resolves a differing response timezone through onTimezoneResolved", async () => {
    const { onTimezoneResolved } = setup({ timezone: "UTC" });

    await screen.findByRole("radio", { name: /9:00 AM - 10:00 AM/ });

    await waitFor(() =>
      expect(onTimezoneResolved).toHaveBeenCalledWith(TIMEZONE),
    );
  });

  it("renders a caller-supplied intro instead of the default", () => {
    const intro = "Choose a new time for this booking.";
    setup({ intro });

    expect(screen.getByText(intro)).toBeInTheDocument();
    expect(screen.queryByText(BOOKING_SCHEDULE_INTRO)).toBeNull();
  });
});
