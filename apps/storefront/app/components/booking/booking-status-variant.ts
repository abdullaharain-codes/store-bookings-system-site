import type { ComponentProps } from "react";
import type { Badge } from "@ecommerce/ui";

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>["variant"]>;

/** ONE named booking status -> badge variant map (kept outside the component file). */
const BOOKING_STATUS_BADGE_VARIANT: Record<string, BadgeVariant> = {
  pending: "warning",
  confirmed: "info",
  technician_on_the_way: "info",
  completed: "success",
  cancelled: "error",
};

export function bookingStatusBadgeVariant(status: string): BadgeVariant {
  return BOOKING_STATUS_BADGE_VARIANT[status] ?? "default";
}
