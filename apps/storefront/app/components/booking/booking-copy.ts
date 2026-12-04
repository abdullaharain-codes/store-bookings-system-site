import {
  DEVICE_TYPES,
  ISSUE_TYPES,
  type BookingCancellationReason,
  type BookingStatus,
  type DeviceType,
  type IssueType,
} from "@ecommerce/api-client";

/**
 * Booking wizard copy (B5-1). Kept out of the components so React Fast Refresh
 * still sees component-only modules, and so tests and UI read the same strings.
 */

export const BOOKING_TITLE = "Book a doorstep repair";
export const BOOKING_INTRO =
  "Choose a service, tell us what is wrong, and pick a time that works.";
export const BOOKING_STEP_ANNOUNCEMENT = (
  step: number,
  total: number,
  label: string,
) => `Step ${step} of ${total}: ${label}`;

export const BOOKING_STEPS = [
  { id: "service", label: "Service" },
  { id: "device", label: "Device & problem" },
  { id: "schedule", label: "Date & time" },
  { id: "address", label: "Address" },
  { id: "review", label: "Review & confirm" },
] as const;

export const BOOKING_BACK_LABEL = "Back";
export const BOOKING_CONTINUE_LABEL = "Continue";
export const BOOKING_CONFIRM_LABEL = "Confirm booking";
export const BOOKING_CONFIRM_PENDING_LABEL = "Confirming...";
export const BOOKING_SESSION_PENDING_LABEL = "Checking your session...";
export const BOOKING_GUEST_CONFIRM_NOTE =
  "You will sign in to confirm. Your choices are saved, and nothing is booked until you click Confirm again.";
export const BOOKING_CONFIRM_ERROR =
  "We couldn't create your booking. Please try again.";
export const BOOKING_GENDER_LINK_LABEL = "Go to profile";
export const BOOKING_GENDER_LINK_HREF = "/account/profile";
export const BOOKING_LOGIN_PATH = "/login";
export const BOOKING_PATH = "/booking";

// --- Step 1: service -------------------------------------------------------

export const BOOKING_SERVICE_LOADING_LABEL = "Loading services";
export const BOOKING_SERVICE_ERROR_TITLE = "Services unavailable";
export const BOOKING_SERVICE_ERROR_MESSAGE =
  "We couldn't load the service list. Please try again.";
export const BOOKING_SERVICE_RETRY_LABEL = "Try again";
export const BOOKING_SERVICE_EMPTY_TITLE = "No services available";
export const BOOKING_SERVICE_EMPTY_MESSAGE =
  "There are no published services right now.";
export const BOOKING_SERVICE_LEGEND = "Available services";
export const BOOKING_SERVICE_REQUIRED = "Choose a service.";
export const BOOKING_DURATION_SUFFIX = "min";

// --- Step 2: device and problem -------------------------------------------

export const BOOKING_ISSUE_LABELS: Record<IssueType, string> = {
  hardware: "Hardware",
  software: "Software",
  network: "Network",
  other: "Other",
};

export const BOOKING_DEVICE_LABELS: Record<DeviceType, string> = {
  laptop: "Laptop",
  desktop: "Desktop",
  printer: "Printer",
  router: "Router",
  other: "Other",
};

export const BOOKING_ISSUE_OPTIONS = ISSUE_TYPES.map((value) => ({
  value,
  label: BOOKING_ISSUE_LABELS[value],
}));

export const BOOKING_DEVICE_OPTIONS = DEVICE_TYPES.map((value) => ({
  value,
  label: BOOKING_DEVICE_LABELS[value],
}));

export const BOOKING_ISSUE_LABEL = "Issue type";
export const BOOKING_DEVICE_LABEL = "Device type";
export const BOOKING_DEVICE_INTRO =
  "Tell us what needs fixing so the technician arrives prepared.";
export const BOOKING_ISSUE_PLACEHOLDER = "Choose an issue type";
export const BOOKING_DEVICE_PLACEHOLDER = "Choose a device type";
export const BOOKING_BRAND_LABEL = "Brand";
export const BOOKING_MODEL_LABEL = "Model (optional)";
export const BOOKING_PROBLEM_LABEL = "Problem description";
export const BOOKING_PROBLEM_HINT = "At least 10 characters.";
export const BOOKING_PROBLEM_MAX = 2000;
export const BOOKING_ISSUE_REQUIRED = "Choose an issue type.";
export const BOOKING_DEVICE_REQUIRED = "Choose a device type.";
export const BOOKING_BRAND_REQUIRED = "Enter the brand.";
export const BOOKING_BRAND_MAX = 100;
export const BOOKING_BRAND_TOO_LONG = "Use 100 characters or fewer.";
export const BOOKING_MODEL_MAX = 100;
export const BOOKING_MODEL_TOO_LONG = "Use 100 characters or fewer.";
export const BOOKING_PROBLEM_REQUIRED = "Enter at least 10 characters.";
export const BOOKING_PROBLEM_TOO_LONG = "Use 2000 characters or fewer.";

// --- Step 3: date and time -------------------------------------------------

export const BOOKING_DATE_LABEL = "Preferred date";
export const BOOKING_SCHEDULE_INTRO =
  "Times are shown in the business timezone returned by the server.";
export const BOOKING_SLOT_LEGEND = "Available times";
export const BOOKING_AVAILABILITY_LOADING_LABEL = "Loading availability";
export const BOOKING_AVAILABILITY_ERROR_TITLE = "Availability unavailable";
export const BOOKING_AVAILABILITY_ERROR_MESSAGE =
  "We couldn't load available times. Please try again.";
export const BOOKING_AVAILABILITY_RETRY_LABEL = "Try again";
export const BOOKING_DATE_REQUIRED = "Choose a date.";
export const BOOKING_SLOT_REQUIRED = "Choose an available time.";
export const BOOKING_SLOT_CONFLICT_MESSAGE =
  "This time slot is no longer available. Please choose a different time.";
export const BOOKING_GENDER_PREREQUISITE_MESSAGE =
  "Please set your gender in your profile before booking.";
export const BOOKING_ADDRESS_INVALID =
  "Check the address details and try again.";
export const BOOKING_CHOOSE_DATE_MESSAGE =
  "Choose a date to see available times.";
export const BOOKING_NO_SLOTS_MESSAGE = "No slots available on this date.";
export const BOOKING_NEXT_AVAILABLE_LABEL = "Next available";
export const BOOKING_USE_NEXT_SLOT_LABEL = "Use this slot";
export const BOOKING_NEXT_AVAILABLE_PREFIX = "Next available:";
export const BOOKING_NO_UPCOMING_MESSAGE = "No upcoming availability.";

// --- Step 4: address -------------------------------------------------------

export const BOOKING_ADDRESS_LEGEND = "Delivery address";
export const BOOKING_ADDRESS_LOADING_LABEL = "Loading addresses";
export const BOOKING_ADDRESS_ERROR_TITLE = "Addresses unavailable";
export const BOOKING_ADDRESS_ERROR_MESSAGE =
  "We couldn't load your addresses. Please try again.";
export const BOOKING_ADDRESS_RETRY_LABEL = "Try again";
export const BOOKING_ADDRESS_EMPTY_TITLE = "You have no saved addresses yet.";
export const BOOKING_ADDRESS_EMPTY_MESSAGE =
  "Add one address to continue with this booking.";
export const BOOKING_ADD_ADDRESS_LABEL = "Add a new address";
export const BOOKING_EDIT_ADDRESS_LABEL = "Edit address";
export const BOOKING_GUEST_ADDRESS_INTRO =
  "Sign in to use a saved address, or enter one for this booking. You will sign in only when you confirm.";
export const BOOKING_ADDRESS_REQUIRED =
  "Add or choose a delivery address.";
export const BOOKING_ADDRESS_MAP_LINK_MISSING =
  "This address needs a Google Maps link before booking.";
export const BOOKING_ADDRESS_CITY_UNSERVED = (city: string) =>
  `We do not currently serve ${city}.`;
export const BOOKING_SERVICEABLE_PREFIX = "We currently serve:";
export const BOOKING_ALL_AREAS_MESSAGE = "We currently serve all areas.";
export const BOOKING_GUEST_ADDRESS_CITY_UNSERVED =
  "Choose an address in a served area.";

// --- Step 5: review --------------------------------------------------------

export const BOOKING_REVIEW_SERVICE_LABEL = "Service";
export const BOOKING_REVIEW_ISSUE_LABEL = "Issue type";
export const BOOKING_REVIEW_DEVICE_LABEL = "Device type";
export const BOOKING_REVIEW_BRAND_LABEL = "Brand";
export const BOOKING_REVIEW_MODEL_LABEL = "Model";
export const BOOKING_REVIEW_PROBLEM_LABEL = "Problem";
export const BOOKING_REVIEW_SLOT_LABEL = "Date & time";
export const BOOKING_REVIEW_ADDRESS_LABEL = "Address";
export const BOOKING_REVIEW_NOT_PROVIDED = "Not provided";
export const BOOKING_REVIEW_LOADING_ADDRESS = "Loading address...";

// --- Detail placeholder ----------------------------------------------------

export const BOOKING_DETAIL_TITLE = "Booking details";
export const BOOKING_DETAIL_ACCOUNT_LABEL = "My bookings";
export const BOOKING_DETAIL_BACK_LABEL = "Back to bookings";
export const BOOKING_DETAIL_BACK_HREF = "/account/bookings";
export const BOOKING_DETAIL_LOADING_LABEL = "Loading booking";
export const BOOKING_DETAIL_ERROR_TITLE = "Booking unavailable";
export const BOOKING_DETAIL_ERROR_MESSAGE =
  "We couldn't load this booking. Please try again.";
export const BOOKING_DETAIL_RETRY_LABEL = "Try again";
export const BOOKING_DETAIL_STATUS_LABEL = "Status";
export const BOOKING_DETAIL_APPOINTMENT_LABEL = "Appointment";
export const BOOKING_DETAIL_SERVICE_LABEL = "Service";
export const BOOKING_DETAIL_DEVICE_LABEL = "Device & problem";
export const BOOKING_DETAIL_ISSUE_TYPE_LABEL = "Issue type";
export const BOOKING_DETAIL_DEVICE_TYPE_LABEL = "Device type";
export const BOOKING_DETAIL_BRAND_LABEL = "Brand";
export const BOOKING_DETAIL_MODEL_LABEL = "Model";
export const BOOKING_DETAIL_DURATION_LABEL = "Duration";
export const BOOKING_DETAIL_PRICE_RANGE_LABEL = "Price range";
export const BOOKING_DETAIL_FINAL_PRICE_LABEL = "Final price";
export const BOOKING_DETAIL_CANCELLATION_LABEL = "Cancellation";
export const BOOKING_DETAIL_CANCELLATION_REASON_LABEL = "Reason";
export const BOOKING_DETAIL_CANCELLATION_NOTE_LABEL = "Note";
export const BOOKING_DETAIL_RESCHEDULED_FROM_LABEL = (id: number) =>
  `Rescheduled from booking #${id}`;
export const BOOKING_CANCELLATION_REASON_LABELS: Record<
  BookingCancellationReason,
  string
> = {
  customer: "Cancelled by you",
  admin: "Cancelled by support",
  rescheduled: "Rescheduled",
};
export const BOOKING_DETAIL_PROBLEM_LABEL = "Problem";
export const BOOKING_DETAIL_NOT_PROVIDED = "Not provided";
export const BOOKING_DETAIL_SLOT_LABEL = "Scheduled time";
export const BOOKING_DETAIL_ADDRESS_LABEL = "Service address";
export const BOOKING_DETAIL_MAP_LINK_LABEL = "Open in Google Maps";
export const BOOKING_DETAIL_NOT_FOUND_TITLE = "Booking not found";
export const BOOKING_DETAIL_NOT_FOUND_MESSAGE =
  "This booking does not exist or is not available to your account.";
export const BOOKING_DETAIL_BOOKED_MESSAGE =
  "Your booking is confirmed. We will contact you before the visit.";
export const BOOKING_DETAIL_BOOKED_ANNOUNCEMENT =
  "Booking confirmed. Your booking reference is ready.";

// --- Customer reschedule (B5-2d) ------------------------------------------

export const BOOKING_RESCHEDULE_TITLE = "Reschedule booking";
export const BOOKING_RESCHEDULE_LINK_LABEL = "Reschedule booking";
export const BOOKING_RESCHEDULE_BACK_LABEL = "Back to booking";
export const BOOKING_RESCHEDULE_CURRENT_LABEL = "Current appointment";
export const BOOKING_RESCHEDULE_INTRO =
  "Choose a new date and time for this booking.";
export const BOOKING_RESCHEDULE_SELECTED_LABEL = "New appointment";
export const BOOKING_RESCHEDULE_CONFIRM_LABEL = "Confirm reschedule";
export const BOOKING_RESCHEDULE_CONFIRM_PENDING_LABEL = "Rescheduling...";
export const BOOKING_RESCHEDULE_GENERIC_ERROR =
  "We couldn't reschedule this booking. Please try again.";
export const BOOKING_RESCHEDULE_BLOCKED_FALLBACK =
  "This booking cannot be rescheduled.";
export const BOOKING_RESCHEDULE_SUCCESS_ANNOUNCEMENT = "Booking rescheduled";
export const BOOKING_RESCHEDULE_BANNER =
  "Your booking has been rescheduled. We will contact you before the new visit.";
export const BOOKING_RESCHEDULE_BANNER_ANNOUNCEMENT =
  "Booking rescheduled. Your new booking reference is ready.";

export const BOOKING_CANCEL_LABEL = "Cancel booking";
export const BOOKING_CANCEL_CONFIRM_TITLE = "Cancel booking?";
export const BOOKING_CANCEL_CONFIRM_MESSAGE =
  "This will cancel your appointment. You cannot undo this.";
export const BOOKING_CANCEL_CONFIRM_ACTION = "Cancel booking";
export const BOOKING_CANCEL_KEEP_ACTION = "Keep booking";
export const BOOKING_CANCEL_SUCCESS_ANNOUNCEMENT = "Booking cancelled";
export const BOOKING_CANCEL_GENERIC_ERROR =
  "We couldn't cancel this booking. Please try again.";

export const BOOKING_LIST_PATH = "/account/bookings";
export const BOOKING_LIST_HUB_LABEL = "My bookings";
export const BOOKING_LIST_TITLE = "My bookings";
export const BOOKING_LIST_LOADING_LABEL = "Loading bookings";
export const BOOKING_LIST_ERROR_TITLE = "Bookings unavailable";
export const BOOKING_LIST_ERROR_MESSAGE =
  "We couldn't load your bookings. Please try again.";
export const BOOKING_LIST_RETRY_LABEL = "Try again";
export const BOOKING_LIST_EMPTY_TITLE = "No bookings yet";
export const BOOKING_LIST_EMPTY_MESSAGE =
  "When you book a doorstep repair, it will appear here.";
export const BOOKING_LIST_EMPTY_ACTION_LABEL = "Book a service";
export const BOOKING_LIST_EMPTY_ACTION_HREF = "/booking";
export const BOOKING_LIST_SERVICE_LABEL = "Service";
export const BOOKING_LIST_SLOT_LABEL = "Date & time";
export const BOOKING_LIST_STATUS_LABEL = "Status";
export const BOOKING_LIST_ACTIONS_LABEL = "Actions";
export const BOOKING_LIST_SERVICE_FALLBACK = "Service booking";
export const BOOKING_LIST_RESCHEDULED_LABEL = "Rescheduled";
export const BOOKING_LIST_DETAIL_LABEL = "View details";
export const BOOKING_LIST_PAGE_ARIA_LABEL = "Booking pages";

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  technician_on_the_way: "Technician on the way",
  completed: "Completed",
  cancelled: "Cancelled",
};
