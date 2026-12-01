import { useEffect, useRef, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router";
import {
  getBooking,
  isAllowedMapLink,
  type Booking,
} from "@ecommerce/api-client";
import { ErrorState, LoadingSkeleton } from "@ecommerce/ui";
import { siteConfig } from "../../config/site";
import { queryKeys } from "../../hooks/query-keys";
import { getApiErrorStatus } from "../../lib/api-error";
import { formatSlotRange } from "../../lib/booking-time";
import { handleExpiredSession } from "../../lib/handle-expired-session";
import { isNotFoundError } from "../../lib/is-not-found";
import { useAnnounce } from "../common/Announcer";
import { DetailNotFound } from "../common/DetailNotFound";
import { PageContainer } from "../common/PageContainer";
import { PageHeading } from "../common/PageHeading";
import {
  BOOKING_DETAIL_ACCOUNT_LABEL,
  BOOKING_DETAIL_ADDRESS_LABEL,
  BOOKING_DETAIL_BACK_HREF,
  BOOKING_DETAIL_BACK_LABEL,
  BOOKING_DETAIL_BOOKED_ANNOUNCEMENT,
  BOOKING_DETAIL_BOOKED_MESSAGE,
  BOOKING_DETAIL_ERROR_MESSAGE,
  BOOKING_DETAIL_ERROR_TITLE,
  BOOKING_DETAIL_LOADING_LABEL,
  BOOKING_DETAIL_MAP_LINK_LABEL,
  BOOKING_DETAIL_NOT_FOUND_MESSAGE,
  BOOKING_DETAIL_NOT_FOUND_TITLE,
  BOOKING_DETAIL_NOT_PROVIDED,
  BOOKING_DETAIL_PROBLEM_LABEL,
  BOOKING_DETAIL_RETRY_LABEL,
  BOOKING_DETAIL_SERVICE_LABEL,
  BOOKING_DETAIL_SLOT_LABEL,
  BOOKING_DETAIL_STATUS_LABEL,
  BOOKING_DETAIL_TIMEZONE,
  BOOKING_DETAIL_TITLE,
  BOOKING_STATUS_LABELS,
} from "./booking-copy";

function Fact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="font-medium text-[var(--color-text-secondary)]">
        {label}
      </dt>
      <dd className="text-[var(--color-text-primary)]">{children}</dd>
    </div>
  );
}

function addressLines(booking: Booking): string[] {
  return [
    booking.recipient_name ?? "",
    booking.phone ?? "",
    booking.address_line_1 ?? "",
    booking.address_line_2 ?? "",
    booking.city ?? "",
    booking.postal_code ?? "",
  ].filter((line) => line.trim().length > 0);
}

/**
 * Minimal /account/bookings/:id placeholder (B5-1). The full bookings list,
 * cancel and reschedule UI belong to B5-2; this page exists so the wizard's
 * success redirect lands on a real, guarded screen.
 */
export function BookingDetailView({ bookingId }: { bookingId: number }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const announce = useAnnounce();
  const announced = useRef(false);
  const booked = searchParams.get("booked") === "1";
  const validId = Number.isInteger(bookingId) && bookingId > 0;

  const bookingQuery = useQuery({
    queryKey: queryKeys.booking(bookingId),
    queryFn: () => getBooking(bookingId),
    enabled: validId,
    retry: false,
  });

  // A non-numeric / non-positive :id can never be a real booking, so treat it
  // as not-found immediately - no request, no endless skeleton.
  const notFound =
    !validId || isNotFoundError(bookingQuery.error);
  const booking = bookingQuery.data?.booking ?? null;

  useEffect(() => {
    if (getApiErrorStatus(bookingQuery.error) === 401) {
      handleExpiredSession();
    }
  }, [bookingQuery.error]);

  useEffect(() => {
    if (!booked || !booking || announced.current) return;
    announced.current = true;
    announce(BOOKING_DETAIL_BOOKED_ANNOUNCEMENT);
  }, [booked, booking, announce]);

  if (notFound) {
    return (
      <>
        <title>{`${BOOKING_DETAIL_NOT_FOUND_TITLE} | ${siteConfig.name}`}</title>
        <meta name="robots" content="noindex" />
        <PageContainer>
          <DetailNotFound
            title={BOOKING_DETAIL_NOT_FOUND_TITLE}
            message={BOOKING_DETAIL_NOT_FOUND_MESSAGE}
            breadcrumbItems={[
              { label: BOOKING_DETAIL_ACCOUNT_LABEL, href: BOOKING_DETAIL_BACK_HREF },
              { label: BOOKING_DETAIL_NOT_FOUND_TITLE },
            ]}
            backHref={BOOKING_DETAIL_BACK_HREF}
            backLabel={BOOKING_DETAIL_BACK_LABEL}
            onNavigate={(href) => navigate(href)}
          />
        </PageContainer>
      </>
    );
  }

  if (bookingQuery.isError) {
    return (
      <>
        <title>{`${BOOKING_DETAIL_ERROR_TITLE} | ${siteConfig.name}`}</title>
        <PageContainer>
          <h1 className="sr-only">{BOOKING_DETAIL_ERROR_TITLE}</h1>
          <ErrorState
            title={BOOKING_DETAIL_ERROR_TITLE}
            message={BOOKING_DETAIL_ERROR_MESSAGE}
            retryLabel={BOOKING_DETAIL_RETRY_LABEL}
            onRetry={() => void bookingQuery.refetch()}
          />
        </PageContainer>
      </>
    );
  }

  if (!booking) {
    return (
      <>
        <title>{`${BOOKING_DETAIL_LOADING_LABEL} | ${siteConfig.name}`}</title>
        <PageContainer>
          <h1 className="sr-only">{BOOKING_DETAIL_LOADING_LABEL}</h1>
          <LoadingSkeleton label={BOOKING_DETAIL_LOADING_LABEL} />
        </PageContainer>
      </>
    );
  }

  const safeMapLink =
    booking.map_link && isAllowedMapLink(booking.map_link)
      ? booking.map_link
      : null;

  return (
    <>
      <title>{`${BOOKING_DETAIL_TITLE} | ${siteConfig.name}`}</title>
      <PageContainer>
        <PageHeading>{BOOKING_DETAIL_TITLE}</PageHeading>

        {booked && (
          <p
            role="status"
            className="rounded-[var(--radius-sm)] border border-[var(--color-status-success)] bg-[var(--color-surface-base)] p-[var(--space-3)] text-sm text-[var(--color-text-primary)]"
          >
            {BOOKING_DETAIL_BOOKED_MESSAGE}
          </p>
        )}

        <dl className="grid gap-[var(--space-4)] text-sm sm:grid-cols-2">
          <Fact label={BOOKING_DETAIL_STATUS_LABEL}>
            {BOOKING_STATUS_LABELS[booking.status]}
          </Fact>
          <Fact label={BOOKING_DETAIL_SERVICE_LABEL}>
            {booking.service?.name ?? BOOKING_DETAIL_NOT_PROVIDED}
          </Fact>
          <Fact label={BOOKING_DETAIL_SLOT_LABEL}>
            {formatSlotRange(
              booking.scheduled_slot_start,
              booking.scheduled_slot_end,
              BOOKING_DETAIL_TIMEZONE,
            )}
          </Fact>
          <Fact label={BOOKING_DETAIL_ADDRESS_LABEL}>
            <span className="flex flex-col">
              {addressLines(booking).map((line, index) => (
                <span key={`${line}-${index}`}>{line}</span>
              ))}
            </span>
            {safeMapLink && (
              <a
                href={safeMapLink}
                target="_blank"
                rel="noreferrer"
                className="mt-[var(--space-2)] inline-block text-sm font-medium text-[var(--color-brand-accent)] hover:underline"
              >
                {BOOKING_DETAIL_MAP_LINK_LABEL}
              </a>
            )}
          </Fact>
          {booking.problem_description && (
            <Fact label={BOOKING_DETAIL_PROBLEM_LABEL}>
              <span className="whitespace-pre-line">
                {booking.problem_description}
              </span>
            </Fact>
          )}
        </dl>
      </PageContainer>
    </>
  );
}
