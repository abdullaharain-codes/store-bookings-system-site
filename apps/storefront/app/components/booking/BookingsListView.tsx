import { useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { getBookings } from "@ecommerce/api-client";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Pagination,
  buttonStyles,
} from "@ecommerce/ui";
import { siteConfig } from "../../config/site";
import { queryKeys } from "../../hooks/query-keys";
import { useRedirectToLastPage } from "../../hooks/use-redirect-to-last-page";
import { getApiErrorStatus } from "../../lib/api-error";
import { formatSlotRange } from "../../lib/booking-time";
import { handleExpiredSession } from "../../lib/handle-expired-session";
import { PageContainer } from "../common/PageContainer";
import { PageHeading } from "../common/PageHeading";
import { bookingStatusBadgeVariant } from "./booking-status-variant";
import {
  BOOKING_LIST_ACTIONS_LABEL,
  BOOKING_LIST_DETAIL_LABEL,
  BOOKING_LIST_EMPTY_ACTION_HREF,
  BOOKING_LIST_EMPTY_ACTION_LABEL,
  BOOKING_LIST_EMPTY_MESSAGE,
  BOOKING_LIST_EMPTY_TITLE,
  BOOKING_LIST_ERROR_MESSAGE,
  BOOKING_LIST_ERROR_TITLE,
  BOOKING_LIST_LOADING_LABEL,
  BOOKING_LIST_PAGE_ARIA_LABEL,
  BOOKING_LIST_PATH,
  BOOKING_LIST_RESCHEDULED_LABEL,
  BOOKING_LIST_RETRY_LABEL,
  BOOKING_LIST_SERVICE_FALLBACK,
  BOOKING_LIST_SERVICE_LABEL,
  BOOKING_LIST_SLOT_LABEL,
  BOOKING_LIST_STATUS_LABEL,
  BOOKING_LIST_TITLE,
  BOOKING_STATUS_LABELS,
} from "./booking-copy";

function parsePage(raw: string | null): number {
  if (raw === null) return 1;
  if (/^\d+$/.test(raw)) {
    const page = Number(raw);
    if (page >= 1) return page;
  }
  return 1;
}

function setPageParam(
  searchParams: URLSearchParams,
  setSearchParams: (params: URLSearchParams) => void,
  page: number,
) {
  const params = new URLSearchParams(searchParams);
  if (page > 1) {
    params.set("page", String(page));
  } else {
    params.delete("page");
  }
  setSearchParams(params);
}

export function BookingsListView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get("page"));

  const bookingsQuery = useQuery({
    queryKey: queryKeys.bookingsPage(page),
    queryFn: () => getBookings(page > 1 ? page : undefined),
    placeholderData: keepPreviousData,
  });

  const data = bookingsQuery.data?.bookings;

  useRedirectToLastPage(data, (lastPage) =>
    lastPage > 1
      ? `${BOOKING_LIST_PATH}?page=${lastPage}`
      : BOOKING_LIST_PATH,
  );

  useEffect(() => {
    if (getApiErrorStatus(bookingsQuery.error) === 401) {
      handleExpiredSession();
    }
  }, [bookingsQuery.error]);

  const hasBookings = data && data.data.length > 0;
  const isEmpty = data && data.data.length === 0 && data.total === 0;

  return (
    <>
      <title>{`${BOOKING_LIST_TITLE} | ${siteConfig.name}`}</title>
      <PageContainer>
        {bookingsQuery.isPending ? (
          <>
            <h1 className="sr-only">{BOOKING_LIST_LOADING_LABEL}</h1>
            <LoadingSkeleton label={BOOKING_LIST_LOADING_LABEL} items={3} />
          </>
        ) : bookingsQuery.isError ? (
          <>
            <h1 className="sr-only">{BOOKING_LIST_ERROR_TITLE}</h1>
            <ErrorState
              title={BOOKING_LIST_ERROR_TITLE}
              message={BOOKING_LIST_ERROR_MESSAGE}
              retryLabel={BOOKING_LIST_RETRY_LABEL}
              onRetry={() => bookingsQuery.refetch()}
            />
          </>
        ) : isEmpty ? (
          <>
            <h1 className="sr-only">{BOOKING_LIST_EMPTY_TITLE}</h1>
            <EmptyState
              title={BOOKING_LIST_EMPTY_TITLE}
              description={BOOKING_LIST_EMPTY_MESSAGE}
            />
            <div className="flex justify-center">
              <Link
                to={BOOKING_LIST_EMPTY_ACTION_HREF}
                className={buttonStyles({ variant: "primary" })}
              >
                {BOOKING_LIST_EMPTY_ACTION_LABEL}
              </Link>
            </div>
          </>
        ) : hasBookings && data ? (
          <>
            <PageHeading>{BOOKING_LIST_TITLE}</PageHeading>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border-default)] text-left">
                    <th className="pb-[var(--space-2)] font-medium text-[var(--color-text-secondary)]">
                      {BOOKING_LIST_SERVICE_LABEL}
                    </th>
                    <th className="pb-[var(--space-2)] font-medium text-[var(--color-text-secondary)]">
                      {BOOKING_LIST_SLOT_LABEL}
                    </th>
                    <th className="pb-[var(--space-2)] font-medium text-[var(--color-text-secondary)]">
                      {BOOKING_LIST_STATUS_LABEL}
                    </th>
                    <th className="pb-[var(--space-2)]">
                      <span className="sr-only">
                        {BOOKING_LIST_ACTIONS_LABEL}
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((booking) => {
                    const rescheduled =
                      booking.status === "cancelled" &&
                      booking.cancellation_reason === "rescheduled";
                    return (
                      <tr
                        key={booking.id}
                        className="border-b border-[var(--color-border-default)]"
                      >
                        <td className="py-[var(--space-3)] text-[var(--color-text-primary)]">
                          {booking.service?.name ??
                            BOOKING_LIST_SERVICE_FALLBACK}
                        </td>
                        <td className="py-[var(--space-3)] text-[var(--color-text-secondary)]">
                          {formatSlotRange(
                            booking.scheduled_slot_start,
                            booking.scheduled_slot_end,
                            booking.business_timezone,
                          )}
                        </td>
                        <td className="py-[var(--space-3)]">
                          <div className="flex items-center gap-[var(--space-2)]">
                            <Badge
                              variant={bookingStatusBadgeVariant(
                                booking.status,
                              )}
                            >
                              {BOOKING_STATUS_LABELS[booking.status]}
                            </Badge>
                            {rescheduled && (
                              <span className="text-xs text-[var(--color-text-secondary)]">
                                {BOOKING_LIST_RESCHEDULED_LABEL}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-[var(--space-3)] text-right">
                          <Link
                            to={`${BOOKING_LIST_PATH}/${booking.id}`}
                            className="text-[var(--color-brand-accent)] hover:underline"
                          >
                            {BOOKING_LIST_DETAIL_LABEL}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex justify-center">
              <Pagination
                currentPage={data.current_page}
                lastPage={data.last_page}
                ariaLabel={BOOKING_LIST_PAGE_ARIA_LABEL}
                getHref={(next) =>
                  next > 1
                    ? `${BOOKING_LIST_PATH}?page=${next}`
                    : BOOKING_LIST_PATH
                }
                onPageChange={(next) =>
                  setPageParam(searchParams, setSearchParams, next)
                }
              />
            </div>
          </>
        ) : null}
      </PageContainer>
    </>
  );
}
