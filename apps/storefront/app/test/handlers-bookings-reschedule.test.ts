import { describe, expect, it } from "vitest";
import { rescheduleBooking } from "@ecommerce/api-client";
import { session } from "./handlers";
import {
  getLastBookingRescheduleBody,
  resetBookingsSource,
  seedBooking,
} from "./handlers-bookings";

const NEW_SLOT = {
  scheduled_slot_start: "2027-02-10T04:00:00.000Z",
  scheduled_slot_end: "2027-02-10T05:00:00.000Z",
};

const OLD_SLOT = {
  scheduled_slot_start: "2027-02-09T04:00:00.000Z",
  scheduled_slot_end: "2027-02-09T05:00:00.000Z",
};

describe("reschedule request recording", () => {
  it("records the exact body the api-client sent", async () => {
    session.start();
    seedBooking({ id: 100, ...OLD_SLOT });

    await rescheduleBooking(100, NEW_SLOT);

    expect(getLastBookingRescheduleBody()).toEqual(NEW_SLOT);

    resetBookingsSource();
    expect(getLastBookingRescheduleBody()).toBeNull();
  });

  it("records a rejected reschedule body before validation runs", async () => {
    session.start();
    seedBooking({ id: 100, ...OLD_SLOT });

    await expect(rescheduleBooking(100, OLD_SLOT)).rejects.toMatchObject({
      response: { status: 422 },
    });

    expect(getLastBookingRescheduleBody()).toEqual(OLD_SLOT);
  });
});
