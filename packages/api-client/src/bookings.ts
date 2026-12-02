/**
 * Typed wrappers around the customer booking and service availability endpoints
 * (Laravel API v1).
 *
 * Server contract (STEP 0, BK-0, 2026-11-23):
 * - POST   /bookings                    -> 201 { booking } (loads service)
 * - GET    /bookings                    -> 200 { bookings: paginator } (loads service)
 * - GET    /bookings/{id}               -> 200 { booking } (loads service)
 * - POST   /bookings/{id}/cancel        -> 200 { booking } (loads service)
 * - POST   /bookings/{id}/reschedule    -> 201 { booking } (new row, loads service)
 * - GET    /serviceable-areas           -> 200 { cities, restricted }
 * - GET    /services/{slug}/availability?date=YYYY-MM-DD[&mode=nearest]
 *                                       -> 200 { service, date, timezone, slots, nearest_slot? }
 *
 * Availability lives here (not services.ts) because BK-0 allowed files include
 * bookings.ts but not services.ts; it is exported from the package index.
 * No attachments are accepted by StoreBookingRequest (BE9 adds the photo).
 */
import apiClient from "./api-client";
import type { Paginator } from "./catalog";
import type { Gender } from "./stores/auth-store";

// --- Shared complaint enums (mirror the server constants) -------------------

/**
 * Mirrors App\Modules\Scheduling\Support\BookingIssueTypes::all(). Exported
 * once here so the wizard, MSW and tests cannot drift from the server enum.
 */
export const ISSUE_TYPES = [
  "hardware",
  "software",
  "network",
  "other",
] as const;

export type IssueType = (typeof ISSUE_TYPES)[number];

/**
 * Mirrors App\Modules\Scheduling\Support\BookingDeviceTypes::all().
 */
export const DEVICE_TYPES = [
  "laptop",
  "desktop",
  "printer",
  "router",
  "other",
] as const;

export type DeviceType = (typeof DEVICE_TYPES)[number];

export type BookingCancellationReason = "customer" | "rescheduled" | "admin";

// --- Entity types -----------------------------------------------------------

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "technician_on_the_way"
  | "completed"
  | "cancelled";

export interface BookingServiceSummary {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  price_min: string;
  price_max: string;
  duration_minutes: number;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  [key: string]: unknown;
}

export interface Booking {
  id: number;
  user_id: number;
  service_id: number;
  address_id: number | null;
  technician_id?: number | null;
  scheduled_slot_start: string;
  scheduled_slot_end: string;
  status: BookingStatus;
  problem_description: string | null;
  issue_type: IssueType | null;
  device_type: DeviceType | null;
  brand: string | null;
  model: string | null;
  /** Immutable address snapshot captured when the booking was created. */
  recipient_name: string | null;
  phone: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  postal_code: string | null;
  map_link: string | null;
  customer_gender: Gender | null;
  final_price?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: BookingCancellationReason | null;
  cancellation_note?: string | null;
  rescheduled_from_id?: number | null;
  created_at?: string;
  updated_at?: string;
  /**
   * Server-authoritative customer action flags from CustomerBookingPresenter
   * (BE7d). Admin booking payloads are not decorated with these keys.
   */
  can_cancel: boolean;
  can_reschedule: boolean;
  cancel_blocked_reason: string | null;
  reschedule_blocked_reason: string | null;
  business_timezone: string;
  service?: BookingServiceSummary;
  [key: string]: unknown;
}

// --- Availability types -----------------------------------------------------

export interface AvailabilitySlot {
  start: string;
  end: string;
}

export interface ServiceAvailabilityService {
  id: number;
  slug: string;
  duration_minutes: number;
}

export interface ServiceAvailabilityResponse {
  service: ServiceAvailabilityService;
  date: string;
  timezone: string;
  slots: AvailabilitySlot[];
  nearest_slot?: AvailabilitySlot | null;
}

// --- Request / response types -----------------------------------------------

export interface CreateBookingData {
  service_id: number;
  /** Exact availability window. The server normalizes it to UTC. */
  scheduled_slot_start: string;
  scheduled_slot_end: string;
  address_id: number;
  issue_type: IssueType;
  device_type: DeviceType;
  brand: string;
  model?: string | null;
  problem_description: string;
}

export interface RescheduleBookingData {
  scheduled_slot_start: string;
  scheduled_slot_end: string;
}

export interface ServiceableAreasResponse {
  cities: string[];
  restricted: boolean;
}

export interface BookingResponse {
  booking: Booking;
}

export type BookingsPaginator = Paginator<Booking>;

export interface BookingsResponse {
  bookings: BookingsPaginator;
}

// --- Endpoint wrappers ------------------------------------------------------

export async function getServiceAvailability(
  slug: string,
  date: string,
  mode?: "nearest",
): Promise<ServiceAvailabilityResponse> {
  const params: { date: string; mode?: "nearest" } = { date };
  if (mode !== undefined) {
    params.mode = mode;
  }
  const { data } = await apiClient.get<ServiceAvailabilityResponse>(
    `/services/${slug}/availability`,
    { params },
  );
  return data;
}

export async function createBooking(
  payload: CreateBookingData,
): Promise<BookingResponse> {
  const { data } = await apiClient.post<BookingResponse>("/bookings", payload);
  return data;
}

export async function getBookings(page?: number): Promise<BookingsResponse> {
  const params = page !== undefined ? { page } : undefined;
  const { data } = await apiClient.get<BookingsResponse>("/bookings", { params });
  return data;
}

export async function getBooking(id: number): Promise<BookingResponse> {
  const { data } = await apiClient.get<BookingResponse>(`/bookings/${id}`);
  return data;
}

export async function cancelBooking(id: number): Promise<BookingResponse> {
  const { data } = await apiClient.post<BookingResponse>(`/bookings/${id}/cancel`);
  return data;
}

export async function rescheduleBooking(
  id: number,
  payload: RescheduleBookingData,
): Promise<BookingResponse> {
  const { data } = await apiClient.post<BookingResponse>(
    `/bookings/${id}/reschedule`,
    payload,
  );
  return data;
}

/** Public endpoint: the cities the business currently serves. No auth. */
export async function getServiceableAreas(): Promise<ServiceableAreasResponse> {
  const { data } = await apiClient.get<ServiceableAreasResponse>(
    "/serviceable-areas",
  );
  return data;
}
