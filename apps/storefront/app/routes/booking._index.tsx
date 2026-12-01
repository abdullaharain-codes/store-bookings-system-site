import { BookingWizard } from "../components/booking/BookingWizard";

/**
 * /booking (TASK B5-1) — the public multi-step wizard. The route stays thin:
 * the wizard owns the store, queries, document title and single h1. It is
 * deliberately NOT behind require-auth (guests can fill steps 1-4) and is
 * excluded from prerender(), because a per-user booking surface must stay pure
 * CSR.
 */
export default function BookingIndex() {
  return <BookingWizard />;
}
