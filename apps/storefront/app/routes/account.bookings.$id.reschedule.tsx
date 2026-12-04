import { useParams } from "react-router";
import { RescheduleBookingView } from "../components/booking/RescheduleBookingView";

/**
 * /account/bookings/:id/reschedule (B5-2d) — thin wrapper behind require-auth.
 * The view owns its query, title and single h1; the route stays loader-free and
 * client-side only.
 */
export default function RescheduleBookingRoute() {
  const { id } = useParams();
  return <RescheduleBookingView bookingId={Number(id)} />;
}
