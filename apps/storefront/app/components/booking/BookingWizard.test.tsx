import { useEffect } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useLocation } from "react-router";
import { useAuthStore } from "@ecommerce/api-client";
import {
  API_URL,
  SERVICES_URL,
  callCounts,
  session,
  setServicesListSource,
  testServices,
  testUser,
} from "../../test/handlers";
import {
  getLastBookingCreateBody,
  resetBookingsSource,
  setAvailabilityService,
  setBookingConflictError,
  setBookingUserGender,
  setServiceableCities,
} from "../../test/handlers-bookings";
import {
  setAddressesSource,
  testAddresses,
} from "../../test/handlers-addresses";
import { server } from "../../test/server";
import { renderWithProviders } from "../../test/utils";
import { BookingWizard } from "./BookingWizard";
import {
  clearBookingWizardDraft,
  createInitialBookingDraft,
  useBookingWizardStore,
  type BookingWizardDraft,
} from "./booking-wizard-store";

const service = testServices[0];
const DATE = "2027-01-15";
const SLOT_START = `${DATE}T09:00:00+05:00`;
const SLOT_END = `${DATE}T10:00:00+05:00`;

function authenticate() {
  session.start();
  useAuthStore.setState({
    user: testUser,
    isAuthenticated: true,
    isSessionChecked: true,
  });
}

function guest() {
  session.end();
  useAuthStore.setState({
    user: null,
    isAuthenticated: false,
    isSessionChecked: true,
  });
}

function seedDraft(patch: Partial<BookingWizardDraft>, step: number) {
  useBookingWizardStore.setState({
    draft: { ...createInitialBookingDraft(), ...patch },
    step,
  });
}

function reviewDraft(): Partial<BookingWizardDraft> {
  return {
    service: {
      id: service.id,
      name: service.name,
      slug: service.slug,
      price_min: service.price_min,
      price_max: service.price_max,
      duration_minutes: service.duration_minutes,
    },
    issueType: "hardware",
    deviceType: "laptop",
    brand: "Dell",
    model: "XPS 13",
    problemDescription: "The screen flickers after startup.",
    date: DATE,
    slot: { start: SLOT_START, end: SLOT_END },
    timezone: "Asia/Karachi",
    addressId: 1,
  };
}

async function selectServiceAndContinue(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("radio", { name: /Laptop Screen Repair/ }),
  );
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { level: 2, name: "Device & problem" });
}

async function fillDeviceStep(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText("Issue type"), "hardware");
  await user.selectOptions(screen.getByLabelText("Device type"), "laptop");
  await user.type(screen.getByLabelText("Brand"), "Dell");
  await user.type(screen.getByLabelText("Model (optional)"), "XPS 13");
  await user.type(
    screen.getByLabelText("Problem description"),
    "The screen flickers after startup.",
  );
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { level: 2, name: "Date & time" });
}

async function chooseSlot(user: ReturnType<typeof userEvent.setup>) {
  fireEvent.change(screen.getByLabelText("Preferred date"), {
    target: { value: DATE },
  });
  await user.click(
    await screen.findByRole("radio", { name: /9:00 AM - 10:00 AM/ }),
  );
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { level: 2, name: "Address" });
}

async function fillGuestAddress(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Add a new address" }));
  await user.type(screen.getByLabelText("Recipient name"), "Ali Khan");
  await user.type(screen.getByLabelText("Phone"), "03001234567");
  await user.type(screen.getByLabelText("Address line 1"), "12 Mall Road");
  await user.type(screen.getByLabelText("City"), "Karachi");
  await user.type(screen.getByLabelText("Postal code (optional)"), "54000");
  await user.type(
    screen.getByLabelText("Google Maps link"),
    "https://www.google.com/maps/place/Karachi",
  );
  await user.click(screen.getByRole("button", { name: "Save address" }));
}

describe("BookingWizard", () => {
  beforeEach(() => {
    clearBookingWizardDraft();
    resetBookingsSource();
    setServicesListSource(testServices);
    setAvailabilityService({
      id: service.id,
      slug: service.slug,
      duration_minutes: service.duration_minutes,
    });
    setServiceableCities(["Lahore", "Karachi"]);
    setBookingUserGender("male");
    setAddressesSource(testAddresses);
    authenticate();
  });

  it("renders the service step, preselects ?service=slug and moves to step 2", async () => {
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, {
      entry: "/booking?service=network-setup",
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Book a doorstep repair" }),
    ).toBeInTheDocument();
    const preselected = await screen.findByRole("radio", { name: /Network Setup/ });
    await waitFor(() => expect(preselected).toBeChecked());

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Device & problem" }),
    ).toBeInTheDocument();
  });

  it("renders the published service list empty and error states", async () => {
    setServicesListSource([]);
    const { unmount } = renderWithProviders(<BookingWizard />, {
      entry: "/booking",
    });

    expect(await screen.findByText("No services available")).toBeInTheDocument();
    expect(
      screen.getByText("There are no published services right now."),
    ).toBeInTheDocument();
    unmount();

    server.use(
      http.get(SERVICES_URL, () =>
        HttpResponse.json({ message: "Server Error" }, { status: 500 }),
      ),
    );
    renderWithProviders(<BookingWizard />, { entry: "/booking" });
    expect(await screen.findByText("Services unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("keeps the guest on step 2 and explains every invalid field", async () => {
    guest();
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    await selectServiceAndContinue(user);
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Choose an issue type.")).toBeInTheDocument();
    expect(screen.getByText("Choose a device type.")).toBeInTheDocument();
    expect(screen.getByText("Enter the brand.")).toBeInTheDocument();
    expect(screen.getByText("Enter at least 10 characters.")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Device & problem" }),
    ).toBeInTheDocument();
  });

  it("updates the problem counter and rejects a short description", async () => {
    guest();
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    await selectServiceAndContinue(user);
    await user.selectOptions(screen.getByLabelText("Issue type"), "software");
    await user.selectOptions(screen.getByLabelText("Device type"), "printer");
    await user.type(screen.getByLabelText("Brand"), "HP");
    await user.type(screen.getByLabelText("Problem description"), "short");

    expect(screen.getByText("5/2000")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("Enter at least 10 characters.")).toBeInTheDocument();
  });

  it("fetches slots for the chosen date and uses the server timezone in labels", async () => {
    guest();
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    await selectServiceAndContinue(user);
    await fillDeviceStep(user);
    fireEvent.change(screen.getByLabelText("Preferred date"), {
      target: { value: DATE },
    });

    expect(
      await screen.findByRole("radio", { name: /Fri, 15 Jan 2027, 9:00 AM - 10:00 AM/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /10:15 AM - 11:15 AM/ })).toBeInTheDocument();
  });

  it("shows the empty-day message and fetches the nearest slot on demand", async () => {
    guest();
    server.use(
      http.get(
        `${API_URL}/services/${service.slug}/availability`,
        ({ request }) => {
          const url = new URL(request.url);
          const date = url.searchParams.get("date") ?? DATE;
          const mode = url.searchParams.get("mode");
          const payload = {
            service: {
              id: service.id,
              slug: service.slug,
              duration_minutes: service.duration_minutes,
            },
            date,
            timezone: "Asia/Karachi",
            slots: [],
          };
          if (mode === "nearest") {
            return HttpResponse.json({
              ...payload,
              nearest_slot: {
                start: "2027-01-16T09:00:00+05:00",
                end: "2027-01-16T10:00:00+05:00",
              },
            });
          }
          return HttpResponse.json(payload);
        },
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    await selectServiceAndContinue(user);
    await fillDeviceStep(user);
    fireEvent.change(screen.getByLabelText("Preferred date"), {
      target: { value: DATE },
    });

    expect(
      await screen.findByText("No slots available on this date."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next available" }));

    expect(
      await screen.findByText("Sat, 16 Jan 2027, 9:00 AM - 10:00 AM"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use this slot" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Address" }),
    ).toBeInTheDocument();
  });

  it("disables a saved address in a non-served city and explains why", async () => {
    setServiceableCities(["Karachi"]);
    seedDraft(reviewDraft(), 3);
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    const home = await screen.findByRole("radio", { name: /Home/ });
    expect(home).toBeDisabled();
    expect(screen.getByText("We do not currently serve Lahore.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Office/ })).toBeEnabled();
    expect(
      screen.getByText("We currently serve: Karachi."),
    ).toBeInTheDocument();
  });

  it("blocks a saved address without a map link", async () => {
    setAddressesSource(
      testAddresses.map((address) =>
        address.id === 1 ? { ...address, map_link: null } : address,
      ),
    );
    seedDraft(reviewDraft(), 3);
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    expect(await screen.findByRole("radio", { name: /Home/ })).toBeDisabled();
    expect(
      screen.getByText("This address needs a Google Maps link before booking."),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Office/ })).toBeEnabled();
  });

  it("allows every address when the serviceable list is empty", async () => {
    setServiceableCities([]);
    seedDraft(reviewDraft(), 3);
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    expect(await screen.findByRole("radio", { name: /Home/ })).toBeEnabled();
    expect(screen.getByRole("radio", { name: /Office/ })).toBeEnabled();
    expect(screen.getByText("We currently serve all areas.")).toBeInTheDocument();
  });

  it("posts the exact UTC payload, creates the booking and lands on the success URL", async () => {
    seedDraft(reviewDraft(), 4);
    const user = userEvent.setup();
    const { probe } = renderWithProviders(<BookingWizard />, {
      entry: "/booking",
    });

    expect(
      await screen.findByRole("heading", { level: 2, name: "Review & confirm" }),
    ).toBeInTheDocument();
    expect(screen.getByText("The screen flickers after startup.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    await waitFor(() =>
      expect(probe.path).toBe("/account/bookings/100?booked=1"),
    );
    expect(callCounts.bookingCreate).toBe(1);
    expect(getLastBookingCreateBody()).toEqual({
      service_id: service.id,
      scheduled_slot_start: "2027-01-15T04:00:00.000Z",
      scheduled_slot_end: "2027-01-15T05:00:00.000Z",
      address_id: 1,
      issue_type: "hardware",
      device_type: "laptop",
      brand: "Dell",
      model: "XPS 13",
      problem_description: "The screen flickers after startup.",
    });
  });

  it("returns to step 3 and refetches availability when the slot was taken", async () => {
    seedDraft(reviewDraft(), 4);
    setBookingConflictError(true);
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    await screen.findByRole("heading", { level: 2, name: "Review & confirm" });
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    expect(
      await screen.findByText(
        "This time slot is no longer available. Please choose a different time.",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Date & time" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(callCounts.bookingAvailability).toBeGreaterThan(0));
  });

  it("links a missing-gender 422 to the profile and never guesses", async () => {
    seedDraft(reviewDraft(), 4);
    setBookingUserGender(null);
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    await screen.findByRole("heading", { level: 2, name: "Review & confirm" });
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    expect(
      await screen.findByText("Please set your gender in your profile before booking."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to profile" })).toHaveAttribute(
      "href",
      "/account/profile",
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Review & confirm" }),
    ).toBeInTheDocument();
  });

  it("guest confirm goes to /login with from=/booking, preserves every field, and never auto-submits", async () => {
    guest();
    let location: ReturnType<typeof useLocation> | null = null;
    function Probe() {
      const current = useLocation();
      useEffect(() => {
        location = current;
      }, [current]);
      return null;
    }

    const user = userEvent.setup();
    const first = renderWithProviders(
      <>
        <BookingWizard />
        <Probe />
      </>,
      { entry: "/booking" },
    );

    await selectServiceAndContinue(user);
    await fillDeviceStep(user);
    await chooseSlot(user);
    await fillGuestAddress(user);
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByRole("heading", { level: 2, name: "Review & confirm" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Karachi")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    await waitFor(() => expect(location?.pathname).toBe("/login"));
    expect((location as { state?: { from?: string } } | null)?.state?.from).toBe(
      "/booking",
    );
    expect(callCounts.addressCreate).toBe(0);
    expect(callCounts.bookingCreate).toBe(0);

    first.unmount();
    authenticate();
    const resumed = renderWithProviders(
      <>
        <BookingWizard />
        <Probe />
      </>,
      { entry: "/booking" },
    );

    expect(
      await screen.findByRole("heading", { level: 2, name: "Review & confirm" }),
    ).toBeInTheDocument();
    expect(screen.getByText("The screen flickers after startup.")).toBeInTheDocument();
    expect(screen.getByText("Karachi")).toBeInTheDocument();
    expect(callCounts.addressCreate).toBe(0);
    expect(callCounts.bookingCreate).toBe(0);

    const resumeUser = userEvent.setup();
    await resumeUser.click(screen.getByRole("button", { name: "Confirm booking" }));
    await waitFor(() =>
      expect(location?.pathname).toBe("/account/bookings/100"),
    );
    expect(callCounts.addressCreate).toBe(1);
    expect(callCounts.bookingCreate).toBe(1);
    expect(getLastBookingCreateBody()).toMatchObject({ address_id: 3 });
    resumed.unmount();
  });

  it("keeps every answer when moving Back and forward again", async () => {
    guest();
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, { entry: "/booking" });

    await selectServiceAndContinue(user);
    await user.selectOptions(screen.getByLabelText("Issue type"), "hardware");
    await user.selectOptions(screen.getByLabelText("Device type"), "laptop");
    await user.type(screen.getByLabelText("Brand"), "Dell");
    await user.type(screen.getByLabelText("Model (optional)"), "XPS 13");
    await user.type(
      screen.getByLabelText("Problem description"),
      "The screen flickers after startup.",
    );
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { level: 2, name: "Date & time" });

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Device & problem" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Issue type")).toHaveValue("hardware");
    expect(screen.getByLabelText("Device type")).toHaveValue("laptop");
    expect(screen.getByLabelText("Brand")).toHaveValue("Dell");
    expect(screen.getByLabelText("Model (optional)")).toHaveValue("XPS 13");
    expect(screen.getByLabelText("Problem description")).toHaveValue(
      "The screen flickers after startup.",
    );

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Service" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Laptop Screen Repair/ }),
    ).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Device & problem" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Problem description")).toHaveValue(
      "The screen flickers after startup.",
    );
  });

  it("announces the new step and moves focus to its heading", async () => {
    guest();
    const user = userEvent.setup();
    renderWithProviders(<BookingWizard />, {
      entry: "/booking",
      withAnnouncer: true,
    });

    await selectServiceAndContinue(user);

    const heading = screen.getByRole("heading", {
      level: 2,
      name: "Device & problem",
    });
    await waitFor(() => expect(heading).toHaveFocus());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Step 2 of 5: Device & problem",
      ),
    );
  });
});
