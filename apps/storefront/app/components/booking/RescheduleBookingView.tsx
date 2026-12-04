import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import {
  getBooking,
  rescheduleBooking,
  type AvailabilitySlot,
} from "@ecommerce/api-client";
import {
  Button,
  ErrorState,
  LoadingSkeleton,
  buttonStyles,
} from "@ecommerce/ui";
import { siteConfig } from "../../config/site";
import { queryKeys } from "../../hooks/query-keys";
import {
  getApiErrorStatus,
  userMessageFor,
} from "../../lib/api-error";
import { formatSlotRange, toUtcSlot } from "../../lib/booking-time";
import { handleExpiredSession } from "../../lib/handle-expired-session";
import { isNotFoundError } from "../../lib/is-not-found";
import { useAnnounce } from "../common/Announcer";
import { DetailNotFound } from "../common/DetailNotFound";
import { PageContainer } from "../common/PageContainer";
import { PageHeading } from "../common/PageHeading";
import { SlotPicker } from "./SlotPicker";
import {
  BOOKING_DETAIL_ACCOUNT_LABEL,
  BOOKING_DETAIL_BACK_HREF,
  BOOKING_DETAIL_BACK_LABEL,
  BOOKING_DETAIL_ERROR_MESSAGE,
  BOOKING_DETAIL_ERROR_TITLE,
  BOOKING_DETAIL_LOADING_LABEL,
  BOOKING_DETAIL_NOT_FOUND_MESSAGE,
  BOOKING_DETAIL_NOT_FOUND_TITLE,
  BOOKING_DETAIL_NOT_PROVIDED,
  BOOKING_DETAIL_RETRY_LABEL,
  BOOKING_DETAIL_SERVICE_LABEL,
  BOOKING_DETAIL_SLOT_LABEL,
  BOOKING_LIST_PATH,
  BOOKING_RESCHEDULE_BACK_LABEL,
  BOOKING_RESCHEDULE_BLOCKED_FALLBACK,
  BOOKING_RESCHEDULE_CONFIRM_LABEL,
  BOOKING_RESCHEDULE_CONFIRM_PENDING_LABEL,
  BOOKING_RESCHEDULE_CURRENT_LABEL,
  BOOKING_RESCHEDULE_GENERIC_ERROR,
  BOOKING_RESCHEDULE_INTRO,
  BOOKING_RESCHEDULE_SELECTED_LABEL,
  BOOKING_RESCHEDULE_SUCCESS_ANNOUNCEMENT,
  BOOKING_RESCHEDULE_TITLE,
} from "./booking-copy";

function Fact({
  label,
  children,
}: {
  label: string;
  children: string;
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

/**
 * Customer reschedule flow (B5-2d). The server owns the action flag and the
 * blocked reason; this page only offers the form while `can_reschedule` is
 * true. Choosing a slot never submits: the shopper has to press Confirm, and
 * the synchronous ref prevents a rapid double click from sending two requests.
 */
export function RescheduleBookingView({ bookingId }: { bookingId: number }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const announce = useAnnounce();
  const validId = Number.isInteger(bookingId) && bookingId > 0;

  const [date, setDate] = useState("");
  const [timezone, setTimezone] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNotFound, setSubmitNotFound] = useState(false);
  const rescheduleInFlightRef = useRef(false);

  const bookingQuery = useQuery({
    queryKey: queryKeys.booking(bookingId),
    queryFn: () => getBooking(bookingId),
    enabled: validId,
    retry: false,
  });

  const booking = bookingQuery.data?.booking ?? null;
  const notFound = !validId || isNotFoundError(bookingQuery.error);
  const showNotFound = notFound || submitNotFound;

  useEffect(() => {
    if (getApiErrorStatus(bookingQuery.error) === 401) {
      handleExpiredSession();
    }
  }, [bookingQuery.error]);

  const rescheduleMutation = useMutation({
    mutationFn: (payload: {
      scheduled_slot_start: string;
      scheduled_slot_end: string;
    }) => rescheduleBooking(bookingId, payload),
    onSuccess: (response) => {
      rescheduleInFlightRef.current = false;
      setSubmitError(null);
      queryClient.setQueryData(
        queryKeys.booking(response.booking.id),
        response,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings });
      announce(BOOKING_RESCHEDULE_SUCCESS_ANNOUNCEMENT);
      navigate(`/account/bookings/${response.booking.id}?rescheduled=1`, {
        replace: true,
      });
    },
    onError: (error) => {
      rescheduleInFlightRef.current = false;
      const status = getApiErrorStatus(error);
      if (status === 404) {
        setSubmitNotFound(true);
        return;
      }
      if (status === 401) {
        handleExpiredSession();
        return;
      }

      setSubmitError(
        userMessageFor(error, BOOKING_RESCHEDULE_GENERIC_ERROR),
      );
      if (status === 422) {
        // Any domain 422 means the server's view of this booking may have
        // changed. Never string-match the message: clear the stale choice,
        // re-read availability and the booking, and keep the server message.
        setSelectedSlot(null);
        const serviceSlug = booking?.service?.slug;
        if (serviceSlug && date) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.serviceAvailability(serviceSlug, date),
          });
        }
        void bookingQuery.refetch();
      }
    },
  });

  function handleConfirm() {
    if (rescheduleInFlightRef.current || !selectedSlot) return;
    rescheduleInFlightRef.current = true;
    setSubmitError(null);
    rescheduleMutation.mutate({
      scheduled_slot_start: toUtcSlot(selectedSlot.start),
      scheduled_slot_end: toUtcSlot(selectedSlot.end),
    });
  }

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

  const effectiveTimezone = timezone ?? booking.business_timezone;
  const canReschedule = booking.can_reschedule === true;

  if (!canReschedule) {
    return (
      <>
        <title>{`${BOOKING_RESCHEDULE_TITLE} | ${siteConfig.name}`}</title>
        <PageContainer>
          <div className="flex flex-col items-start gap-[var(--space-3)]">
            <Link
              to={`${BOOKING_LIST_PATH}/${booking.id}`}
              className={buttonStyles({ variant: "secondary" })}
            >
              {BOOKING_RESCHEDULE_BACK_LABEL}
            </Link>
            <PageHeading>{BOOKING_RESCHEDULE_TITLE}</PageHeading>
          </div>

          {submitError && (
            <p
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--color-status-error)] p-[var(--space-3)] text-sm text-[var(--color-text-primary)]"
            >
              {submitError}
            </p>
          )}

          <p className="text-sm text-[var(--color-text-secondary)]">
            {booking.reschedule_blocked_reason ??
              BOOKING_RESCHEDULE_BLOCKED_FALLBACK}
          </p>
        </PageContainer>
      </>
    );
  }

  return (
    <>
      <title>{`${BOOKING_RESCHEDULE_TITLE} | ${siteConfig.name}`}</title>
      <PageContainer>
        <div className="flex flex-col items-start gap-[var(--space-3)]">
          <Link
            to={`${BOOKING_LIST_PATH}/${booking.id}`}
            className={buttonStyles({ variant: "secondary" })}
          >
            {BOOKING_RESCHEDULE_BACK_LABEL}
          </Link>
          <PageHeading>{BOOKING_RESCHEDULE_TITLE}</PageHeading>
        </div>

        <section
          aria-label={BOOKING_RESCHEDULE_CURRENT_LABEL}
          className="rounded-[var(--radius-md)] border border-[var(--color-border-default)] p-[var(--space-4)]"
        >
          <h2 className="mb-[var(--space-3)] font-[family-name:var(--font-family-display)] text-[length:var(--font-size-lg)] font-semibold text-[var(--color-text-primary)]">
            {BOOKING_RESCHEDULE_CURRENT_LABEL}
          </h2>
          <dl className="grid gap-[var(--space-4)] text-sm sm:grid-cols-2">
            <Fact label={BOOKING_DETAIL_SERVICE_LABEL}>
              {booking.service?.name ?? BOOKING_DETAIL_NOT_PROVIDED}
            </Fact>
            <Fact label={BOOKING_DETAIL_SLOT_LABEL}>
              {formatSlotRange(
                booking.scheduled_slot_start,
                booking.scheduled_slot_end,
                effectiveTimezone,
              )}
            </Fact>
          </dl>
        </section>

        {submitError && (
          <p
            role="alert"
            className="rounded-[var(--radius-sm)] border border-[var(--color-status-error)] p-[var(--space-3)] text-sm text-[var(--color-text-primary)]"
          >
            {submitError}
          </p>
        )}

        <SlotPicker
          serviceSlug={booking.service?.slug ?? ""}
          date={date}
          timezone={effectiveTimezone}
          selectedSlot={selectedSlot}
          intro={BOOKING_RESCHEDULE_INTRO}
          onDateChange={(nextDate) => {
            setDate(nextDate);
            setSelectedSlot(null);
            setSubmitError(null);
          }}
          onSlotSelect={(slot, zone) => {
            setSelectedSlot(slot);
            setTimezone(zone);
            setSubmitError(null);
          }}
          onNearestSelect={({ date: nextDate, slot, timezone: zone }) => {
            setDate(nextDate);
            setSelectedSlot(slot);
            setTimezone(zone);
            setSubmitError(null);
          }}
          onTimezoneResolved={(zone) => setTimezone(zone)}
        />

        <div className="mt-[var(--space-4)] flex flex-wrap items-center gap-[var(--space-3)]">
          <Button
            type="button"
            variant="primary"
            onClick={handleConfirm}
            disabled={!selectedSlot || rescheduleMutation.isPending}
          >
            {rescheduleMutation.isPending
              ? BOOKING_RESCHEDULE_CONFIRM_PENDING_LABEL
              : BOOKING_RESCHEDULE_CONFIRM_LABEL}
          </Button>
          {selectedSlot && (
            <p className="text-sm text-[var(--color-text-secondary)]">
              {`${BOOKING_RESCHEDULE_SELECTED_LABEL}: ${formatSlotRange(
                selectedSlot.start,
                selectedSlot.end,
                effectiveTimezone,
              )}`}
            </p>
          )}
        </div>
      </PageContainer>
    </>
  );
}
