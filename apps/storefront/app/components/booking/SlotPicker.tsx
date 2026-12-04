import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getServiceAvailability,
  type AvailabilitySlot,
} from "@ecommerce/api-client";
import {
  Button,
  ErrorState,
  Input,
  LoadingSkeleton,
} from "@ecommerce/ui";
import { queryKeys } from "../../hooks/query-keys";
import {
  dateInputFromSlot,
  formatSlotRange,
  todayDateInput,
} from "../../lib/booking-time";
import {
  BOOKING_AVAILABILITY_ERROR_MESSAGE,
  BOOKING_AVAILABILITY_ERROR_TITLE,
  BOOKING_AVAILABILITY_LOADING_LABEL,
  BOOKING_AVAILABILITY_RETRY_LABEL,
  BOOKING_CHOOSE_DATE_MESSAGE,
  BOOKING_DATE_LABEL,
  BOOKING_NEXT_AVAILABLE_LABEL,
  BOOKING_NEXT_AVAILABLE_PREFIX,
  BOOKING_NO_SLOTS_MESSAGE,
  BOOKING_NO_UPCOMING_MESSAGE,
  BOOKING_SCHEDULE_INTRO,
  BOOKING_SLOT_LEGEND,
  BOOKING_USE_NEXT_SLOT_LABEL,
} from "./booking-copy";

export interface SlotPickerProps {
  serviceSlug: string;
  date: string;
  timezone: string;
  selectedSlot: { start: string; end: string } | null;
  /** Optional caller copy; defaults to the wizard's schedule explanation. */
  intro?: string;
  dateError?: string | null;
  slotError?: string | null;
  onDateChange(date: string): void;
  onSlotSelect(slot: AvailabilitySlot, timezone: string): void;
  onNearestSelect(selection: {
    date: string;
    slot: AvailabilitySlot;
    timezone: string;
  }): void;
  onTimezoneResolved(timezone: string): void;
}

/**
 * Shared availability picker used by the booking wizard (and, next, by the
 * customer reschedule flow). It owns the two availability queries and the
 * date/slot controls; the caller owns the draft and decides how a selection is
 * persisted. Markup, timezone formatting and copy intentionally match the
 * original wizard ScheduleStep.
 */
export function SlotPicker({
  serviceSlug,
  date,
  timezone,
  selectedSlot,
  intro = BOOKING_SCHEDULE_INTRO,
  dateError,
  slotError,
  onDateChange,
  onSlotSelect,
  onNearestSelect,
  onTimezoneResolved,
}: SlotPickerProps) {
  const [nearestRequested, setNearestRequested] = useState(false);
  const timeZone = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

  const availabilityQuery = useQuery({
    queryKey: queryKeys.serviceAvailability(serviceSlug, date),
    queryFn: () => getServiceAvailability(serviceSlug, date),
    enabled: Boolean(serviceSlug && date),
    retry: false,
  });

  const nearestQuery = useQuery({
    queryKey: queryKeys.serviceAvailability(serviceSlug, date, "nearest"),
    queryFn: () => getServiceAvailability(serviceSlug, date, "nearest"),
    enabled: Boolean(serviceSlug && date && nearestRequested),
    retry: false,
  });

  useEffect(() => {
    const data = availabilityQuery.data;
    if (!data || data.timezone === timezone) return;
    onTimezoneResolved(data.timezone);
  }, [availabilityQuery.data, timezone, onTimezoneResolved]);

  const data = availabilityQuery.data;
  const slots = data?.slots ?? [];
  const displayTimeZone = data?.timezone ?? timeZone;

  function selectNearest(slot: AvailabilitySlot, zone: string) {
    onNearestSelect({
      date: dateInputFromSlot(slot.start, zone),
      slot,
      timezone: zone,
    });
    setNearestRequested(false);
  }

  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      <p className="text-sm text-[var(--color-text-secondary)]">{intro}</p>
      <Input
        label={BOOKING_DATE_LABEL}
        type="date"
        value={date}
        min={todayDateInput(timeZone)}
        error={dateError ?? undefined}
        onChange={(event) => {
          setNearestRequested(false);
          onDateChange(event.target.value);
        }}
      />

      {!date && (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {BOOKING_CHOOSE_DATE_MESSAGE}
        </p>
      )}

      {date && availabilityQuery.isLoading && (
        <LoadingSkeleton
          label={BOOKING_AVAILABILITY_LOADING_LABEL}
          items={2}
        />
      )}

      {date && availabilityQuery.isError && (
        <ErrorState
          title={BOOKING_AVAILABILITY_ERROR_TITLE}
          message={BOOKING_AVAILABILITY_ERROR_MESSAGE}
          retryLabel={BOOKING_AVAILABILITY_RETRY_LABEL}
          onRetry={() => void availabilityQuery.refetch()}
        />
      )}

      {date && data && slots.length > 0 && (
        <fieldset className="flex flex-col gap-[var(--space-2)]">
          <legend className="text-sm font-medium text-[var(--color-text-primary)]">
            {BOOKING_SLOT_LEGEND}
          </legend>
          <div className="grid gap-[var(--space-2)] sm:grid-cols-2">
            {slots.map((slot) => (
              <label
                key={slot.start}
                className={`flex cursor-pointer items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] border p-[var(--space-3)] text-sm ${
                  selectedSlot?.start === slot.start
                    ? "border-[var(--color-brand-accent)] bg-[var(--color-surface-muted)]"
                    : "border-[var(--color-border-default)] bg-[var(--color-surface-base)]"
                }`}
              >
                <input
                  type="radio"
                  name="booking-slot"
                  checked={selectedSlot?.start === slot.start}
                  onChange={() => onSlotSelect(slot, displayTimeZone)}
                />
                <span>{formatSlotRange(slot.start, slot.end, displayTimeZone)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {date && data && slots.length === 0 && (
        <div className="flex flex-col gap-[var(--space-3)] rounded-[var(--radius-md)] border border-[var(--color-border-default)] p-[var(--space-4)]">
          <p className="text-sm text-[var(--color-text-secondary)]">
            {BOOKING_NO_SLOTS_MESSAGE}
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setNearestRequested(true)}
            disabled={nearestQuery.isFetching}
          >
            {BOOKING_NEXT_AVAILABLE_LABEL}
          </Button>
          {nearestQuery.isFetching && (
            <LoadingSkeleton
              label={BOOKING_AVAILABILITY_LOADING_LABEL}
              items={1}
            />
          )}
          {nearestQuery.data?.nearest_slot && (
            <div className="flex flex-col gap-[var(--space-2)]">
              <p className="text-sm font-medium text-[var(--color-text-primary)]">
                <span className="block">
                  {BOOKING_NEXT_AVAILABLE_PREFIX}
                </span>
                <span>
                  {formatSlotRange(
                    nearestQuery.data.nearest_slot.start,
                    nearestQuery.data.nearest_slot.end,
                    nearestQuery.data.timezone,
                  )}
                </span>
              </p>
              <Button
                type="button"
                onClick={() =>
                  selectNearest(
                    nearestQuery.data.nearest_slot as AvailabilitySlot,
                    nearestQuery.data.timezone,
                  )
                }
              >
                {BOOKING_USE_NEXT_SLOT_LABEL}
              </Button>
            </div>
          )}
          {nearestQuery.data && !nearestQuery.data.nearest_slot && (
            <p className="text-sm text-[var(--color-text-secondary)]">
              {BOOKING_NO_UPCOMING_MESSAGE}
            </p>
          )}
        </div>
      )}

      {slotError && (
        <p role="alert" className="text-sm text-[var(--color-status-error)]">
          {slotError}
        </p>
      )}
    </div>
  );
}
