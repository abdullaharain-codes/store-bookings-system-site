import { useParams } from "react-router";
import { BookingDetailView } from "../components/booking/BookingDetailView";

/**
 * /account/bookings/:id (TASK B5-1) — one line into the booking detail
 * placeholder. The view owns its query, title and single h1, so this route
 * stays a thin wrapper behind the require-auth guard and the account layout's
 * <Outlet/>. B5-2 expands the destination into the full bookings experience.
 */
export default function BookingDetailRoute() {
  const { id } = useParams();
  return <BookingDetailView bookingId={Number(id)} />;
}
