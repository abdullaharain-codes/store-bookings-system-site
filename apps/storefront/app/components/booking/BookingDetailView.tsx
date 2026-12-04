import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  cancelBooking,
  getBooking,
  isAllowedMapLink,
  type Booking,
} from "@ecommerce/api-client";
import {
  Badge,
  Button,
  ErrorState,
  LoadingSkeleton,
  Modal,
  buttonStyles,
  formatPrice,
  formatPriceRange,
} from "@ecommerce/ui";
import { siteConfig } from "../../config/site";
import { queryKeys } from "../../hooks/query-keys";
import {
  getApiErrorStatus,
  userMessageFor,
} from "../../lib/api-error";
import { formatSlotRange } from "../../lib/booking-time";
import { handleExpiredSession } from "../../lib/handle-expired-session";
import { isNotFoundError } from "../../lib/is-not-found";
import { useAnnounce } from "../common/Announcer";
import { DetailNotFound } from "../common/DetailNotFound";
import { PageContainer } from "../common/PageContainer";
import { PageHeading } from "../common/PageHeading";
import {
  BOOKING_CANCELLATION_REASON_LABELS,
  BOOKING_CANCEL_CONFIRM_ACTION,
  BOOKING_CANCEL_CONFIRM_MESSAGE,
  BOOKING_CANCEL_CONFIRM_TITLE,
  BOOKING_CANCEL_GENERIC_ERROR,
  BOOKING_CANCEL_KEEP_ACTION,
  BOOKING_CANCEL_LABEL,
  BOOKING_CANCEL_SUCCESS_ANNOUNCEMENT,
  BOOKING_DETAIL_ACCOUNT_LABEL,
  BOOKING_DETAIL_ADDRESS_LABEL,
  BOOKING_DETAIL_APPOINTMENT_LABEL,
  BOOKING_DETAIL_BACK_HREF,
  BOOKING_DETAIL_BACK_LABEL,
  BOOKING_DETAIL_BOOKED_ANNOUNCEMENT,
  BOOKING_DETAIL_BOOKED_MESSAGE,
  BOOKING_DETAIL_BRAND_LABEL,
  BOOKING_DETAIL_CANCELLATION_LABEL,
  BOOKING_DETAIL_CANCELLATION_NOTE_LABEL,
  BOOKING_DETAIL_CANCELLATION_REASON_LABEL,
  BOOKING_DETAIL_DEVICE_LABEL,
  BOOKING_DETAIL_DEVICE_TYPE_LABEL,
  BOOKING_DETAIL_DURATION_LABEL,
  BOOKING_DETAIL_ERROR_MESSAGE,
  BOOKING_DETAIL_ERROR_TITLE,
  BOOKING_DETAIL_FINAL_PRICE_LABEL,
  BOOKING_DETAIL_ISSUE_TYPE_LABEL,
  BOOKING_DETAIL_LOADING_LABEL,
  BOOKING_DETAIL_MAP_LINK_LABEL,
  BOOKING_DETAIL_MODEL_LABEL,
  BOOKING_DETAIL_NOT_FOUND_MESSAGE,
  BOOKING_DETAIL_NOT_FOUND_TITLE,
  BOOKING_DETAIL_NOT_PROVIDED,
  BOOKING_DETAIL_PRICE_RANGE_LABEL,
  BOOKING_DETAIL_PROBLEM_LABEL,
  BOOKING_DETAIL_RESCHEDULED_FROM_LABEL,
  BOOKING_DETAIL_RETRY_LABEL,
  BOOKING_DETAIL_SERVICE_LABEL,
  BOOKING_DETAIL_SLOT_LABEL,
  BOOKING_DETAIL_STATUS_LABEL,
  BOOKING_DETAIL_TITLE,
  BOOKING_DEVICE_LABELS,
  BOOKING_DURATION_SUFFIX,
  BOOKING_ISSUE_LABELS,
  BOOKING_LIST_PATH,
  BOOKING_RESCHEDULE_BANNER,
  BOOKING_RESCHEDULE_BANNER_ANNOUNCEMENT,
  BOOKING_RESCHEDULE_LINK_LABEL,
  BOOKING_STATUS_LABELS,
} from "./booking-copy";
import { bookingStatusBadgeVariant } from "./booking-status-variant";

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

function Section({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="rounded-[var(--radius-md)] border border-[var(--color-border-default)] p-[var(--space-4)]"
    >
      <h2 className="mb-[var(--space-3)] font-[family-name:var(--font-family-display)] text-[length:var(--font-size-lg)] font-semibold text-[var(--color-text-primary)]">
        {label}
      </h2>
      {children}
    </section>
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
 * Full customer booking detail (B5-2c). The server owns every customer action
 * flag: the page only offers Cancel when `can_cancel` is true, and renders the
 * server's own `cancel_blocked_reason` when a pending or confirmed booking is
 * inside the cutoff.
 */
export function BookingDetailView({ bookingId }: { bookingId: number }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const announce = useAnnounce();
  const announced = useRef(false);
  const rescheduledAnnounced = useRef(false);
  const booked = searchParams.get("booked") === "1";
  const rescheduled = searchParams.get("rescheduled") === "1";
  const validId = Number.isInteger(bookingId) && bookingId > 0;

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelNotFound, setCancelNotFound] = useState(false);
  // Synchronous guard: React Query's isPending only flips on the next render,
  // so a rapid double click would otherwise fire two cancel requests.
  const cancelInFlightRef = useRef(false);

  const bookingQuery = useQuery({
    queryKey: queryKeys.booking(bookingId),
    queryFn: () => getBooking(bookingId),
    enabled: validId,
    retry: false,
  });

  const booking = bookingQuery.data?.booking ?? null;
  // A non-numeric / non-positive :id can never be a real booking, so treat it
  // as not-found immediately - no request, no endless skeleton.
  const notFound = !validId || isNotFoundError(bookingQuery.error);
  const showNotFound = notFound || cancelNotFound;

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

  useEffect(() => {
    if (!rescheduled || !booking || rescheduledAnnounced.current) return;
    rescheduledAnnounced.current = true;
    announce(BOOKING_RESCHEDULE_BANNER_ANNOUNCEMENT);
  }, [rescheduled, booking, announce]);

  const cancelMutation = useMutation({
    mutationFn: () => cancelBooking(bookingId),
    onSuccess: (response) => {
      cancelInFlightRef.current = false;
      setConfirmOpen(false);
      setCancelError(null);
      queryClient.setQueryData(queryKeys.booking(bookingId), response);
      queryClient.invalidateQueries({ queryKey: queryKeys.bookings });
      announce(BOOKING_CANCEL_SUCCESS_ANNOUNCEMENT);
    },
    onError: (error) => {
      cancelInFlightRef.current = false;
      setConfirmOpen(false);
      const status = getApiErrorStatus(error);
      if (status === 404) {
        setCancelNotFound(true);
        return;
      }
      if (status === 401) {
        handleExpiredSession();
        return;
      }
      setCancelError(userMessageFor(error, BOOKING_CANCEL_GENERIC_ERROR));
      // The server may have changed the booking (for example the cutoff has
      // passed), so re-read it instead of trusting the stale detail cache.
      void bookingQuery.refetch();
    },
  });

  const startCancel = () => {
    setCancelError(null);
    setConfirmOpen(true);
  };

  const confirmCancel = () => {
    if (cancelInFlightRef.current) return;
    cancelInFlightRef.current = true;
    cancelMutation.mutate();
  };

  if (showNotFound) {
    return (
      <>
        <title>{`${BOOKING_DETAIL_NOT_FOUND_TITLE} | ${siteConfig.name}`}</title>
        <meta name="robots" content="noindex" />
        <PageContainer>
          <DetailNotFound
            title={BOOKING_DETAIL_NOT_FOUND_TITLE}
            message={BOOKING_DETAIL_NOT_FOUND_MESSAGE}
            breadcrumbItems={[
              {
                label: BOOKING_DETAIL_ACCOUNT_LABEL,
                href: BOOKING_DETAIL_BACK_HREF,
              },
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
  const canCancel = booking.can_cancel === true;
  const canReschedule = booking.can_reschedule === true;
  const inActionableStatus =
    booking.status === "pending" || booking.status === "confirmed";
  const bothActionsBlocked = !canCancel && !canReschedule && inActionableStatus;
  const blockedReasons = bothActionsBlocked
    ? Array.from(
        new Set(
          [
            booking.cancel_blocked_reason,
            booking.reschedule_blocked_reason,
          ].filter((reason): reason is string => Boolean(reason)),
        ),
      )
    : !canCancel &&
        inActionableStatus &&
        booking.cancel_blocked_reason
      ? [booking.cancel_blocked_reason]
      : [];
  const service = booking.service;
  const cancellationReason = booking.cancellation_reason
    ? BOOKING_CANCELLATION_REASON_LABELS[booking.cancellation_reason]
    : null;

  return (
    <>
      <title>{`${BOOKING_DETAIL_TITLE} | ${siteConfig.name}`}</title>
      <PageContainer>
        <div className="flex flex-col items-start gap-[var(--space-3)]">
          <Link
            to={BOOKING_DETAIL_BACK_HREF}
            className={buttonStyles({ variant: "secondary" })}
          >
            {BOOKING_DETAIL_BACK_LABEL}
          </Link>
          <PageHeading>{BOOKING_DETAIL_TITLE}</PageHeading>
        </div>

        {booked && (
          <p
            role="status"
            className="rounded-[var(--radius-sm)] border border-[var(--color-status-success)] bg-[var(--color-surface-base)] p-[var(--space-3)] text-sm text-[var(--color-text-primary)]"
          >
            {BOOKING_DETAIL_BOOKED_MESSAGE}
          </p>
        )}

        {rescheduled && (
          <p
            role="status"
            className="rounded-[var(--radius-sm)] border border-[var(--color-status-success)] bg-[var(--color-surface-base)] p-[var(--space-3)] text-sm text-[var(--color-text-primary)]"
          >
            {BOOKING_RESCHEDULE_BANNER}
          </p>
        )}

        <div className="flex flex-col gap-[var(--space-4)]">
          <Section label={BOOKING_DETAIL_APPOINTMENT_LABEL}>
            <dl className="grid gap-[var(--space-4)] text-sm sm:grid-cols-2">
              <Fact label={BOOKING_DETAIL_SLOT_LABEL}>
                {formatSlotRange(
                  booking.scheduled_slot_start,
                  booking.scheduled_slot_end,
                  booking.business_timezone,
                )}
              </Fact>
              <Fact label={BOOKING_DETAIL_STATUS_LABEL}>
                <Badge variant={bookingStatusBadgeVariant(booking.status)}>
                  {BOOKING_STATUS_LABELS[booking.status]}
                </Badge>
              </Fact>
              {booking.status === "completed" &&
                booking.final_price != null && (
                  <Fact label={BOOKING_DETAIL_FINAL_PRICE_LABEL}>
                    {formatPrice(booking.final_price)}
                  </Fact>
                )}
            </dl>
            {booking.rescheduled_from_id != null && (
              <p className="mt-[var(--space-3)] text-sm">
                <Link
                  to={`${BOOKING_LIST_PATH}/${booking.rescheduled_from_id}`}
                  className="font-medium text-[var(--color-brand-accent)] hover:underline"
                >
                  {BOOKING_DETAIL_RESCHEDULED_FROM_LABEL(
                    booking.rescheduled_from_id,
                  )}
                </Link>
              </p>
            )}
          </Section>

          <Section label={BOOKING_DETAIL_SERVICE_LABEL}>
            <dl className="grid gap-[var(--space-4)] text-sm sm:grid-cols-2">
              <Fact label={BOOKING_DETAIL_SERVICE_LABEL}>
                {service?.name ?? BOOKING_DETAIL_NOT_PROVIDED}
              </Fact>
              {service && (
                <>
                  <Fact label={BOOKING_DETAIL_DURATION_LABEL}>
                    {`${service.duration_minutes} ${BOOKING_DURATION_SUFFIX}`}
                  </Fact>
                  <Fact label={BOOKING_DETAIL_PRICE_RANGE_LABEL}>
                    {formatPriceRange(service.price_min, service.price_max)}
                  </Fact>
                </>
              )}
            </dl>
          </Section>

          <Section label={BOOKING_DETAIL_DEVICE_LABEL}>
            <dl className="grid gap-[var(--space-4)] text-sm sm:grid-cols-2">
              <Fact label={BOOKING_DETAIL_ISSUE_TYPE_LABEL}>
                {booking.issue_type
                  ? BOOKING_ISSUE_LABELS[booking.issue_type]
                  : BOOKING_DETAIL_NOT_PROVIDED}
              </Fact>
              <Fact label={BOOKING_DETAIL_DEVICE_TYPE_LABEL}>
                {booking.device_type
                  ? BOOKING_DEVICE_LABELS[booking.device_type]
                  : BOOKING_DETAIL_NOT_PROVIDED}
              </Fact>
              <Fact label={BOOKING_DETAIL_BRAND_LABEL}>
                {booking.brand ?? BOOKING_DETAIL_NOT_PROVIDED}
              </Fact>
              {booking.model && (
                <Fact label={BOOKING_DETAIL_MODEL_LABEL}>
                  {booking.model}
                </Fact>
              )}
              <Fact label={BOOKING_DETAIL_PROBLEM_LABEL}>
                <span className="whitespace-pre-line">
                  {booking.problem_description ??
                    BOOKING_DETAIL_NOT_PROVIDED}
                </span>
              </Fact>
            </dl>
          </Section>

          <Section label={BOOKING_DETAIL_ADDRESS_LABEL}>
            <span className="flex flex-col text-sm text-[var(--color-text-primary)]">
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
          </Section>

          {booking.status === "cancelled" && (
            <Section label={BOOKING_DETAIL_CANCELLATION_LABEL}>
              <dl className="grid gap-[var(--space-4)] text-sm sm:grid-cols-2">
                {cancellationReason && (
                  <Fact label={BOOKING_DETAIL_CANCELLATION_REASON_LABEL}>
                    {cancellationReason}
                  </Fact>
                )}
                {booking.cancellation_note && (
                  <Fact label={BOOKING_DETAIL_CANCELLATION_NOTE_LABEL}>
                    <span className="whitespace-pre-line">
                      {booking.cancellation_note}
                    </span>
                  </Fact>
                )}
              </dl>
            </Section>
          )}
        </div>

        {cancelError && (
          <p
            role="alert"
            className="mt-[var(--space-4)] rounded-[var(--radius-sm)] border border-[var(--color-status-error)] p-[var(--space-3)] text-sm text-[var(--color-text-primary)]"
          >
            {cancelError}
          </p>
        )}

        {(canCancel || canReschedule || blockedReasons.length > 0) && (
          <div className="mt-[var(--space-6)] flex flex-wrap items-center gap-[var(--space-3)]">
            {canReschedule && (
              <Link
                to={`${BOOKING_LIST_PATH}/${booking.id}/reschedule`}
                className={buttonStyles({ variant: "secondary" })}
              >
                {BOOKING_RESCHEDULE_LINK_LABEL}
              </Link>
            )}
            {canCancel && (
              <Button
                type="button"
                variant="secondary"
                onClick={startCancel}
                disabled={cancelMutation.isPending}
              >
                {BOOKING_CANCEL_LABEL}
              </Button>
            )}
            {blockedReasons.map((reason) => (
              <p
                key={reason}
                className="text-sm text-[var(--color-text-secondary)]"
              >
                {reason}
              </p>
            ))}
          </div>
        )}
      </PageContainer>

      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        aria-label={BOOKING_CANCEL_CONFIRM_TITLE}
      >
        <h2 className="text-[length:var(--font-size-lg)] font-semibold text-[var(--color-text-primary)]">
          {BOOKING_CANCEL_CONFIRM_TITLE}
        </h2>
        <p className="mt-[var(--space-2)] text-sm text-[var(--color-text-secondary)]">
          {BOOKING_CANCEL_CONFIRM_MESSAGE}
        </p>
        <div className="mt-[var(--space-4)] flex flex-wrap justify-end gap-[var(--space-3)]">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmOpen(false)}
          >
            {BOOKING_CANCEL_KEEP_ACTION}
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={confirmCancel}
            disabled={cancelMutation.isPending}
          >
            {BOOKING_CANCEL_CONFIRM_ACTION}
          </Button>
        </div>
      </Modal>
    </>
  );
}
