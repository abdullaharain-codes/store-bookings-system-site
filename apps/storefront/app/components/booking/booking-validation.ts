import type { BookingWizardDraft } from "./booking-wizard-store";
import {
  BOOKING_BRAND_MAX,
  BOOKING_BRAND_REQUIRED,
  BOOKING_BRAND_TOO_LONG,
  BOOKING_DATE_REQUIRED,
  BOOKING_DEVICE_REQUIRED,
  BOOKING_ISSUE_REQUIRED,
  BOOKING_MODEL_MAX,
  BOOKING_MODEL_TOO_LONG,
  BOOKING_PROBLEM_REQUIRED,
  BOOKING_PROBLEM_TOO_LONG,
  BOOKING_PROBLEM_MAX,
  BOOKING_SERVICE_REQUIRED,
  BOOKING_SLOT_REQUIRED,
} from "./booking-copy";

export type BookingStepErrors = Record<string, string>;

/** Client-side mirror of StoreBookingRequest's complaint rules. */
export function validateDeviceStep(
  draft: BookingWizardDraft,
): BookingStepErrors {
  const errors: BookingStepErrors = {};

  if (!draft.issueType) errors.issueType = BOOKING_ISSUE_REQUIRED;
  if (!draft.deviceType) errors.deviceType = BOOKING_DEVICE_REQUIRED;

  const brand = draft.brand.trim();
  if (!brand) {
    errors.brand = BOOKING_BRAND_REQUIRED;
  } else if (brand.length > BOOKING_BRAND_MAX) {
    errors.brand = BOOKING_BRAND_TOO_LONG;
  }

  if (draft.model.trim().length > BOOKING_MODEL_MAX) {
    errors.model = BOOKING_MODEL_TOO_LONG;
  }

  const problem = draft.problemDescription.trim();
  if (problem.length < 10) {
    errors.problemDescription = BOOKING_PROBLEM_REQUIRED;
  } else if (problem.length > BOOKING_PROBLEM_MAX) {
    errors.problemDescription = BOOKING_PROBLEM_TOO_LONG;
  }

  return errors;
}

export function validateServiceStep(
  draft: BookingWizardDraft,
): BookingStepErrors {
  return draft.service ? {} : { service: BOOKING_SERVICE_REQUIRED };
}

export function validateScheduleStep(
  draft: BookingWizardDraft,
): BookingStepErrors {
  const errors: BookingStepErrors = {};
  if (!draft.date) errors.date = BOOKING_DATE_REQUIRED;
  if (!draft.slot) errors.slot = BOOKING_SLOT_REQUIRED;
  return errors;
}
