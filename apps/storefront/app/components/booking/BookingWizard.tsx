import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  createAddress,
  createBooking,
  getAddresses,
  getServiceAvailability,
  getServiceableAreas,
  getServices,
  useAuthStore,
  type Address,
  type AvailabilitySlot,
  type CreateAddressData,
  type DeviceType,
  type IssueType,
  type Service,
} from "@ecommerce/api-client";
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingSkeleton,
  Select,
  Stepper,
  Textarea,
  formatPriceRange,
} from "@ecommerce/ui";
import { siteConfig } from "../../config/site";
import { queryKeys } from "../../hooks/query-keys";
import {
  getApiErrorStatus,
  getApiFieldErrors,
  userMessageFor,
} from "../../lib/api-error";
import {
  dateInputFromSlot,
  formatSlotRange,
  todayDateInput,
  toUtcSlot,
} from "../../lib/booking-time";
import { handleExpiredSession } from "../../lib/handle-expired-session";
import { useAnnounce } from "../common/Announcer";
import { PageContainer } from "../common/PageContainer";
import { PageHeading } from "../common/PageHeading";
import { AddressForm } from "../checkout/AddressForm";
import {
  EMPTY_ADDRESS_FORM,
  type AddressFormValues,
} from "../checkout/address-form-validation";
import {
  BOOKING_ADD_ADDRESS_LABEL,
  BOOKING_ADDRESS_CITY_UNSERVED,
  BOOKING_ADDRESS_EMPTY_MESSAGE,
  BOOKING_ADDRESS_EMPTY_TITLE,
  BOOKING_ADDRESS_ERROR_MESSAGE,
  BOOKING_ADDRESS_ERROR_TITLE,
  BOOKING_ADDRESS_INVALID,
  BOOKING_ADDRESS_LEGEND,
  BOOKING_ADDRESS_LOADING_LABEL,
  BOOKING_ADDRESS_MAP_LINK_MISSING,
  BOOKING_ADDRESS_REQUIRED,
  BOOKING_ADDRESS_RETRY_LABEL,
  BOOKING_ALL_AREAS_MESSAGE,
  BOOKING_AVAILABILITY_ERROR_MESSAGE,
  BOOKING_AVAILABILITY_ERROR_TITLE,
  BOOKING_AVAILABILITY_LOADING_LABEL,
  BOOKING_AVAILABILITY_RETRY_LABEL,
  BOOKING_BACK_LABEL,
  BOOKING_BRAND_LABEL,
  BOOKING_BRAND_MAX,
  BOOKING_CHOOSE_DATE_MESSAGE,
  BOOKING_CONFIRM_ERROR,
  BOOKING_CONFIRM_LABEL,
  BOOKING_CONFIRM_PENDING_LABEL,
  BOOKING_CONTINUE_LABEL,
  BOOKING_DATE_LABEL,
  BOOKING_DEVICE_LABEL,
  BOOKING_DEVICE_INTRO,
  BOOKING_DEVICE_LABELS,
  BOOKING_DEVICE_OPTIONS,
  BOOKING_DEVICE_PLACEHOLDER,
  BOOKING_DURATION_SUFFIX,
  BOOKING_EDIT_ADDRESS_LABEL,
  BOOKING_GENDER_LINK_HREF,
  BOOKING_GENDER_LINK_LABEL,
  BOOKING_GENDER_PREREQUISITE_MESSAGE,
  BOOKING_GUEST_ADDRESS_CITY_UNSERVED,
  BOOKING_GUEST_ADDRESS_INTRO,
  BOOKING_GUEST_CONFIRM_NOTE,
  BOOKING_INTRO,
  BOOKING_ISSUE_LABEL,
  BOOKING_ISSUE_LABELS,
  BOOKING_ISSUE_OPTIONS,
  BOOKING_ISSUE_PLACEHOLDER,
  BOOKING_LOGIN_PATH,
  BOOKING_MODEL_LABEL,
  BOOKING_MODEL_MAX,
  BOOKING_NEXT_AVAILABLE_LABEL,
  BOOKING_NEXT_AVAILABLE_PREFIX,
  BOOKING_NO_SLOTS_MESSAGE,
  BOOKING_NO_UPCOMING_MESSAGE,
  BOOKING_PATH,
  BOOKING_PROBLEM_HINT,
  BOOKING_PROBLEM_LABEL,
  BOOKING_PROBLEM_MAX,
  BOOKING_REVIEW_ADDRESS_LABEL,
  BOOKING_REVIEW_BRAND_LABEL,
  BOOKING_REVIEW_DEVICE_LABEL,
  BOOKING_REVIEW_ISSUE_LABEL,
  BOOKING_REVIEW_LOADING_ADDRESS,
  BOOKING_REVIEW_MODEL_LABEL,
  BOOKING_REVIEW_NOT_PROVIDED,
  BOOKING_REVIEW_PROBLEM_LABEL,
  BOOKING_REVIEW_SERVICE_LABEL,
  BOOKING_REVIEW_SLOT_LABEL,
  BOOKING_SCHEDULE_INTRO,
  BOOKING_SERVICE_EMPTY_MESSAGE,
  BOOKING_SERVICE_EMPTY_TITLE,
  BOOKING_SERVICE_ERROR_MESSAGE,
  BOOKING_SERVICE_ERROR_TITLE,
  BOOKING_SERVICE_LEGEND,
  BOOKING_SERVICE_LOADING_LABEL,
  BOOKING_SERVICE_RETRY_LABEL,
  BOOKING_SERVICEABLE_PREFIX,
  BOOKING_SESSION_PENDING_LABEL,
  BOOKING_SLOT_CONFLICT_MESSAGE,
  BOOKING_SLOT_LEGEND,
  BOOKING_STEPS,
  BOOKING_STEP_ANNOUNCEMENT,
  BOOKING_TITLE,
  BOOKING_USE_NEXT_SLOT_LABEL,
} from "./booking-copy";
import {
  validateDeviceStep,
  validateScheduleStep,
  validateServiceStep,
  type BookingStepErrors,
} from "./booking-validation";
import {
  clearBookingWizardDraft,
  useBookingWizardStore,
  type BookingServicePick,
  type BookingWizardDraft,
} from "./booking-wizard-store";

interface SubmitError {
  message: string;
  kind: "generic" | "slot" | "gender";
}

function pickService(service: Service): BookingServicePick {
  return {
    id: service.id,
    name: service.name,
    slug: service.slug,
    price_min: service.price_min,
    price_max: service.price_max,
    duration_minutes: service.duration_minutes,
  };
}

function firstFieldErrors(error: unknown): Record<string, string> {
  const fields = getApiFieldErrors(error);
  const messages: Record<string, string> = {};
  for (const [field, values] of Object.entries(fields)) {
    if (values[0]) messages[field] = values[0];
  }
  return messages;
}

function toCreateAddressData(values: AddressFormValues): CreateAddressData {
  return {
    recipient_name: values.recipient_name.trim(),
    phone: values.phone.trim(),
    address_line_1: values.address_line_1.trim(),
    address_line_2: values.address_line_2.trim() || undefined,
    city: values.city.trim(),
    postal_code: values.postal_code.trim() || undefined,
    label: values.label.trim() || undefined,
    map_link: values.map_link.trim(),
  };
}

function isServedCity(cities: string[], city: string): boolean {
  if (cities.length === 0) return true;
  return cities.some(
    (served) => served.trim().toLowerCase() === city.trim().toLowerCase(),
  );
}

function ServiceStep({
  query,
  selected,
  onSelect,
  error,
}: {
  query: ReturnType<typeof useQuery<Awaited<ReturnType<typeof getServices>>>>;
  selected: BookingServicePick | null;
  onSelect: (service: Service) => void;
  error?: string;
}) {
  if (query.isLoading) {
    return <LoadingSkeleton label={BOOKING_SERVICE_LOADING_LABEL} items={3} />;
  }

  if (query.isError) {
    return (
      <ErrorState
        title={BOOKING_SERVICE_ERROR_TITLE}
        message={BOOKING_SERVICE_ERROR_MESSAGE}
        retryLabel={BOOKING_SERVICE_RETRY_LABEL}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const services = query.data?.data ?? [];

  if (services.length === 0) {
    return (
      <EmptyState
        title={BOOKING_SERVICE_EMPTY_TITLE}
        description={BOOKING_SERVICE_EMPTY_MESSAGE}
      />
    );
  }

  return (
    <fieldset className="flex flex-col gap-[var(--space-3)]">
      <legend className="text-sm font-medium text-[var(--color-text-primary)]">
        {BOOKING_SERVICE_LEGEND}
      </legend>
      <div className="grid gap-[var(--space-3)] sm:grid-cols-2">
        {services.map((service) => {
          const checked = selected?.id === service.id;
          return (
            <label
              key={service.id}
              className={`flex cursor-pointer gap-[var(--space-3)] rounded-[var(--radius-md)] border p-[var(--space-4)] transition-colors ${
                checked
                  ? "border-[var(--color-brand-accent)] bg-[var(--color-surface-muted)]"
                  : "border-[var(--color-border-default)] bg-[var(--color-surface-base)]"
              }`}
            >
              <input
                type="radio"
                name="booking-service"
                className="sr-only"
                checked={checked}
                onChange={() => onSelect(service)}
              />
              <span className="flex flex-1 flex-col gap-[var(--space-1)]">
                <span className="font-medium text-[var(--color-text-primary)]">
                  {service.name}
                </span>
                <span className="text-sm text-[var(--color-text-secondary)]">
                  {formatPriceRange(service.price_min, service.price_max)}
                </span>
                <span className="text-xs text-[var(--color-text-muted)]">
                  {service.duration_minutes} {BOOKING_DURATION_SUFFIX}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-status-error)]">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function DeviceStep({
  draft,
  patch,
  errors,
}: {
  draft: BookingWizardDraft;
  patch: (patch: Partial<BookingWizardDraft>) => void;
  errors: BookingStepErrors;
}) {
  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      <p className="text-sm text-[var(--color-text-secondary)]">
        {BOOKING_DEVICE_INTRO}
      </p>
      <div className="grid gap-[var(--space-3)] sm:grid-cols-2">
        <Select
          label={BOOKING_ISSUE_LABEL}
          value={draft.issueType}
          placeholder={BOOKING_ISSUE_PLACEHOLDER}
          options={BOOKING_ISSUE_OPTIONS}
          error={errors.issueType}
          onChange={(event) =>
            patch({ issueType: event.target.value as IssueType })
          }
        />
        <Select
          label={BOOKING_DEVICE_LABEL}
          value={draft.deviceType}
          placeholder={BOOKING_DEVICE_PLACEHOLDER}
          options={BOOKING_DEVICE_OPTIONS}
          error={errors.deviceType}
          onChange={(event) =>
            patch({ deviceType: event.target.value as DeviceType })
          }
        />
        <Input
          label={BOOKING_BRAND_LABEL}
          value={draft.brand}
          maxLength={BOOKING_BRAND_MAX}
          error={errors.brand}
          onChange={(event) => patch({ brand: event.target.value })}
        />
        <Input
          label={BOOKING_MODEL_LABEL}
          value={draft.model}
          maxLength={BOOKING_MODEL_MAX}
          error={errors.model}
          onChange={(event) => patch({ model: event.target.value })}
        />
      </div>
      <div>
        <Textarea
          label={BOOKING_PROBLEM_LABEL}
          value={draft.problemDescription}
          maxLength={BOOKING_PROBLEM_MAX}
          rows={5}
          error={errors.problemDescription}
          onChange={(event) =>
            patch({ problemDescription: event.target.value })
          }
        />
        <div className="mt-1 flex items-center justify-between gap-[var(--space-3)] text-xs text-[var(--color-text-secondary)]">
          <span>{BOOKING_PROBLEM_HINT}</span>
          <span aria-live="polite">
            {draft.problemDescription.length}/{BOOKING_PROBLEM_MAX}
          </span>
        </div>
      </div>
    </div>
  );
}

function ScheduleStep({
  draft,
  patch,
  errors,
}: {
  draft: BookingWizardDraft;
  patch: (patch: Partial<BookingWizardDraft>) => void;
  errors: BookingStepErrors;
}) {
  const [nearestRequested, setNearestRequested] = useState(false);
  const slug = draft.service?.slug ?? "";
  const timeZone =
    draft.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

  const availabilityQuery = useQuery({
    queryKey: queryKeys.serviceAvailability(slug, draft.date),
    queryFn: () => getServiceAvailability(slug, draft.date),
    enabled: Boolean(slug && draft.date),
    retry: false,
  });

  const nearestQuery = useQuery({
    queryKey: queryKeys.serviceAvailability(slug, draft.date, "nearest"),
    queryFn: () => getServiceAvailability(slug, draft.date, "nearest"),
    enabled: Boolean(slug && draft.date && nearestRequested),
    retry: false,
  });

  useEffect(() => {
    const data = availabilityQuery.data;
    if (!data || data.timezone === draft.timezone) return;
    patch({ timezone: data.timezone });
  }, [availabilityQuery.data, draft.timezone, patch]);

  const data = availabilityQuery.data;
  const slots = data?.slots ?? [];
  const displayTimeZone = data?.timezone ?? timeZone;

  function selectNearest(slot: AvailabilitySlot, zone: string) {
    patch({
      date: dateInputFromSlot(slot.start, zone),
      slot,
      timezone: zone,
    });
    setNearestRequested(false);
  }

  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      <p className="text-sm text-[var(--color-text-secondary)]">
        {BOOKING_SCHEDULE_INTRO}
      </p>
      <Input
        label={BOOKING_DATE_LABEL}
        type="date"
        value={draft.date}
        min={todayDateInput(timeZone)}
        error={errors.date}
        onChange={(event) => {
          setNearestRequested(false);
          patch({ date: event.target.value, slot: null });
        }}
      />

      {!draft.date && (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {BOOKING_CHOOSE_DATE_MESSAGE}
        </p>
      )}

      {draft.date && availabilityQuery.isLoading && (
        <LoadingSkeleton
          label={BOOKING_AVAILABILITY_LOADING_LABEL}
          items={2}
        />
      )}

      {draft.date && availabilityQuery.isError && (
        <ErrorState
          title={BOOKING_AVAILABILITY_ERROR_TITLE}
          message={BOOKING_AVAILABILITY_ERROR_MESSAGE}
          retryLabel={BOOKING_AVAILABILITY_RETRY_LABEL}
          onRetry={() => void availabilityQuery.refetch()}
        />
      )}

      {draft.date && data && slots.length > 0 && (
        <fieldset className="flex flex-col gap-[var(--space-2)]">
          <legend className="text-sm font-medium text-[var(--color-text-primary)]">
            {BOOKING_SLOT_LEGEND}
          </legend>
          <div className="grid gap-[var(--space-2)] sm:grid-cols-2">
            {slots.map((slot) => (
              <label
                key={slot.start}
                className={`flex cursor-pointer items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] border p-[var(--space-3)] text-sm ${
                  draft.slot?.start === slot.start
                    ? "border-[var(--color-brand-accent)] bg-[var(--color-surface-muted)]"
                    : "border-[var(--color-border-default)] bg-[var(--color-surface-base)]"
                }`}
              >
                <input
                  type="radio"
                  name="booking-slot"
                  checked={draft.slot?.start === slot.start}
                  onChange={() => patch({ slot })}
                />
                <span>{formatSlotRange(slot.start, slot.end, displayTimeZone)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {draft.date && data && slots.length === 0 && (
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

      {errors.slot && (
        <p role="alert" className="text-sm text-[var(--color-status-error)]">
          {errors.slot}
        </p>
      )}
    </div>
  );
}

function ServiceableNotice({ cities }: { cities: string[] }) {
  return (
    <p className="text-sm text-[var(--color-text-secondary)]">
      {cities.length === 0
        ? BOOKING_ALL_AREAS_MESSAGE
        : `${BOOKING_SERVICEABLE_PREFIX} ${cities.join(", ")}.`}
    </p>
  );
}

function AddressStep({
  draft,
  patch,
  errors,
  cities,
  isAuthenticated,
  isSessionChecked,
}: {
  draft: BookingWizardDraft;
  patch: (patch: Partial<BookingWizardDraft>) => void;
  errors: BookingStepErrors;
  cities: string[];
  isAuthenticated: boolean;
  isSessionChecked: boolean;
}) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [formValues, setFormValues] = useState<AddressFormValues>(
    draft.guestAddress ?? EMPTY_ADDRESS_FORM,
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [addressError, setAddressError] = useState("");

  const addressesQuery = useQuery({
    queryKey: queryKeys.addresses,
    queryFn: getAddresses,
    enabled: isAuthenticated && isSessionChecked,
    retry: false,
  });

  const createAddressMutation = useMutation({
    mutationFn: (values: AddressFormValues) =>
      createAddress(toCreateAddressData(values)),
    onSuccess: (data) => {
      patch({ addressId: data.address.id, guestAddress: null });
      setFieldErrors({});
      setAddressError("");
      setShowForm(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.addresses });
    },
    onError: (error: unknown) => {
      const fields = firstFieldErrors(error);
      setFieldErrors(fields);
      if (Object.keys(fields).length === 0) {
        setAddressError(userMessageFor(error, BOOKING_ADDRESS_INVALID));
      }
    },
  });

  function submitAddress(values: AddressFormValues) {
    setAddressError("");
    if (!isAuthenticated) {
      patch({ guestAddress: values, addressId: null });
      setShowForm(false);
      return;
    }
    createAddressMutation.mutate(values);
  }

  function openNewForm() {
    setFormValues(EMPTY_ADDRESS_FORM);
    setFieldErrors({});
    setAddressError("");
    setShowForm(true);
  }

  function openGuestEdit() {
    if (!draft.guestAddress) return;
    setFormValues(draft.guestAddress);
    setFieldErrors({});
    setAddressError("");
    setShowForm(true);
  }

  if (isAuthenticated && !isSessionChecked) {
    return (
      <LoadingSkeleton label={BOOKING_ADDRESS_LOADING_LABEL} items={2} />
    );
  }

  const addresses = addressesQuery.data?.addresses ?? [];
  const guestCityUnserved =
    draft.guestAddress !== null &&
    !isServedCity(cities, draft.guestAddress.city);

  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      <ServiceableNotice cities={cities} />

      {!isAuthenticated && (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {BOOKING_GUEST_ADDRESS_INTRO}
        </p>
      )}

      {showForm ? (
        <AddressForm
          values={formValues}
          onChange={setFormValues}
          fieldErrors={fieldErrors}
          onClientErrors={setFieldErrors}
          onSubmit={submitAddress}
          onCancel={() => setShowForm(false)}
          submitting={createAddressMutation.isPending}
        />
      ) : null}

      {!showForm && isAuthenticated && addressesQuery.isLoading && (
        <LoadingSkeleton label={BOOKING_ADDRESS_LOADING_LABEL} items={2} />
      )}

      {!showForm && isAuthenticated && addressesQuery.isError && (
        <ErrorState
          title={BOOKING_ADDRESS_ERROR_TITLE}
          message={BOOKING_ADDRESS_ERROR_MESSAGE}
          retryLabel={BOOKING_ADDRESS_RETRY_LABEL}
          onRetry={() => void addressesQuery.refetch()}
        />
      )}

      {!showForm &&
        isAuthenticated &&
        !addressesQuery.isLoading &&
        !addressesQuery.isError &&
        addresses.length === 0 && (
          <EmptyState
            title={BOOKING_ADDRESS_EMPTY_TITLE}
            description={BOOKING_ADDRESS_EMPTY_MESSAGE}
            actionLabel={BOOKING_ADD_ADDRESS_LABEL}
            onAction={openNewForm}
          />
        )}

      {!showForm && isAuthenticated && addresses.length > 0 && (
        <fieldset className="flex flex-col gap-[var(--space-2)]">
          <legend className="text-sm font-medium text-[var(--color-text-primary)]">
            {BOOKING_ADDRESS_LEGEND}
          </legend>
          {addresses.map((address) => {
            const served = isServedCity(cities, address.city);
            const hasMapLink = Boolean(address.map_link);
            const disabled = !served || !hasMapLink;
            return (
              <label
                key={address.id}
                className={`flex cursor-pointer gap-[var(--space-3)] rounded-[var(--radius-md)] border p-[var(--space-3)] ${
                  draft.addressId === address.id
                    ? "border-[var(--color-brand-accent)] bg-[var(--color-surface-muted)]"
                    : "border-[var(--color-border-default)] bg-[var(--color-surface-base)]"
                } ${disabled ? "cursor-not-allowed opacity-70" : ""}`}
              >
                <input
                  type="radio"
                  name="booking-address"
                  className="mt-1"
                  checked={draft.addressId === address.id}
                  disabled={disabled}
                  onChange={() =>
                    patch({ addressId: address.id, guestAddress: null })
                  }
                />
                <span className="flex flex-col gap-[var(--space-1)] text-sm">
                  <span className="font-medium text-[var(--color-text-primary)]">
                    {address.label || address.recipient_name}
                  </span>
                  <span className="text-[var(--color-text-secondary)]">
                    {address.recipient_name} - {address.phone}
                  </span>
                  <span className="text-[var(--color-text-secondary)]">
                    {address.address_line_1}
                    {address.address_line_2
                      ? `, ${address.address_line_2}`
                      : ""}
                    , {address.city}
                  </span>
                  {!served && (
                    <span className="text-[var(--color-status-error)]">
                      {BOOKING_ADDRESS_CITY_UNSERVED(address.city)}
                    </span>
                  )}
                  {!hasMapLink && (
                    <span className="text-[var(--color-status-error)]">
                      {BOOKING_ADDRESS_MAP_LINK_MISSING}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      {!showForm && draft.guestAddress && (
        <div className="flex flex-col gap-[var(--space-2)] rounded-[var(--radius-md)] border border-[var(--color-border-default)] p-[var(--space-4)]">
          <p className="font-medium text-[var(--color-text-primary)]">
            {draft.guestAddress.recipient_name}
          </p>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {draft.guestAddress.address_line_1}
            {draft.guestAddress.address_line_2
              ? `, ${draft.guestAddress.address_line_2}`
              : ""}
            , {draft.guestAddress.city}
          </p>
          {guestCityUnserved && (
            <p className="text-sm text-[var(--color-status-error)]">
              {BOOKING_ADDRESS_CITY_UNSERVED(draft.guestAddress.city)}{" "}
              {BOOKING_GUEST_ADDRESS_CITY_UNSERVED}
            </p>
          )}
          <div>
            <Button
              type="button"
              variant="secondary"
              onClick={openGuestEdit}
            >
              {BOOKING_EDIT_ADDRESS_LABEL}
            </Button>
          </div>
        </div>
      )}

      {!showForm && !draft.guestAddress && (
        <div>
          <Button type="button" variant="secondary" onClick={openNewForm}>
            {BOOKING_ADD_ADDRESS_LABEL}
          </Button>
        </div>
      )}

      {addressError && (
        <p role="alert" className="text-sm text-[var(--color-status-error)]">
          {addressError}
        </p>
      )}

      {errors.address && (
        <p role="alert" className="text-sm text-[var(--color-status-error)]">
          {errors.address}
        </p>
      )}
    </div>
  );
}

function addressSummary(
  address: Address | AddressFormValues | null,
): string[] {
  if (!address) return [];
  const lines = [
    address.label ?? "",
    address.recipient_name,
    address.phone,
    address.address_line_1,
    address.address_line_2 ?? "",
    address.city,
    address.postal_code ?? "",
  ];
  return lines.filter((line) => line.trim().length > 0);
}

function ReviewStep({
  draft,
  submitError,
  isAuthenticated,
  isSessionChecked,
}: {
  draft: BookingWizardDraft;
  submitError: SubmitError | null;
  isAuthenticated: boolean;
  isSessionChecked: boolean;
}) {
  const addressesQuery = useQuery({
    queryKey: queryKeys.addresses,
    queryFn: getAddresses,
    enabled: isAuthenticated && isSessionChecked,
    retry: false,
  });
  const savedAddress =
    draft.addressId !== null
      ? (addressesQuery.data?.addresses ?? []).find(
          (address) => address.id === draft.addressId,
        ) ?? null
      : null;
  const address = savedAddress ?? draft.guestAddress;
  const addressLines = addressSummary(address);
  const timeZone =
    draft.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      {submitError && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--color-status-error)] bg-[var(--color-status-error)]/10 p-[var(--space-3)] text-sm text-[var(--color-status-error)]"
        >
          <p>{submitError.message}</p>
          {submitError.kind === "gender" && (
            <Link
              className="mt-2 inline-block font-medium underline"
              to={BOOKING_GENDER_LINK_HREF}
            >
              {BOOKING_GENDER_LINK_LABEL}
            </Link>
          )}
        </div>
      )}

      <dl className="grid gap-[var(--space-3)] text-sm sm:grid-cols-2">
        <div>
          <dt className="font-medium text-[var(--color-text-secondary)]">
            {BOOKING_REVIEW_SERVICE_LABEL}
          </dt>
          <dd className="text-[var(--color-text-primary)]">
            {draft.service?.name ?? BOOKING_REVIEW_NOT_PROVIDED}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--color-text-secondary)]">
            {BOOKING_REVIEW_ISSUE_LABEL}
          </dt>
          <dd className="text-[var(--color-text-primary)]">
            {draft.issueType
              ? BOOKING_ISSUE_LABELS[draft.issueType]
              : BOOKING_REVIEW_NOT_PROVIDED}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--color-text-secondary)]">
            {BOOKING_REVIEW_DEVICE_LABEL}
          </dt>
          <dd className="text-[var(--color-text-primary)]">
            {draft.deviceType
              ? BOOKING_DEVICE_LABELS[draft.deviceType]
              : BOOKING_REVIEW_NOT_PROVIDED}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--color-text-secondary)]">
            {BOOKING_REVIEW_BRAND_LABEL}
          </dt>
          <dd className="text-[var(--color-text-primary)]">
            {draft.brand || BOOKING_REVIEW_NOT_PROVIDED}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--color-text-secondary)]">
            {BOOKING_REVIEW_MODEL_LABEL}
          </dt>
          <dd className="text-[var(--color-text-primary)]">
            {draft.model || BOOKING_REVIEW_NOT_PROVIDED}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--color-text-secondary)]">
            {BOOKING_REVIEW_PROBLEM_LABEL}
          </dt>
          <dd className="whitespace-pre-line text-[var(--color-text-primary)]">
            {draft.problemDescription || BOOKING_REVIEW_NOT_PROVIDED}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--color-text-secondary)]">
            {BOOKING_REVIEW_SLOT_LABEL}
          </dt>
          <dd className="text-[var(--color-text-primary)]">
            {draft.slot
              ? formatSlotRange(
                  draft.slot.start,
                  draft.slot.end,
                  timeZone,
                )
              : BOOKING_REVIEW_NOT_PROVIDED}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--color-text-secondary)]">
            {BOOKING_REVIEW_ADDRESS_LABEL}
          </dt>
          <dd className="whitespace-pre-line text-[var(--color-text-primary)]">
            {addressLines.length > 0
              ? addressLines.map((line, index) => (
                  <span key={`${line}-${index}`} className="block">
                    {line}
                  </span>
                ))
              : draft.addressId !== null && addressesQuery.isLoading
                ? BOOKING_REVIEW_LOADING_ADDRESS
                : BOOKING_REVIEW_NOT_PROVIDED}
          </dd>
        </div>
      </dl>

      {!isAuthenticated && (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {BOOKING_GUEST_CONFIRM_NOTE}
        </p>
      )}
    </div>
  );
}

export function BookingWizard() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const step = useBookingWizardStore((state) => state.step);
  const draft = useBookingWizardStore((state) => state.draft);
  const setDraft = useBookingWizardStore((state) => state.setDraft);
  const setStep = useBookingWizardStore((state) => state.setStep);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isSessionChecked = useAuthStore((state) => state.isSessionChecked);
  const announce = useAnnounce();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const preselected = useRef(false);
  const confirmInFlight = useRef(false);
  const [errors, setErrors] = useState<BookingStepErrors>({});
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  const [confirming, setConfirming] = useState(false);

  const servicesQuery = useQuery({
    queryKey: queryKeys.bookingServices,
    queryFn: () => getServices(1, 48),
    retry: false,
  });

  const serviceableAreasQuery = useQuery({
    queryKey: queryKeys.serviceableAreas,
    queryFn: getServiceableAreas,
    enabled: step >= 3,
    retry: false,
  });

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    announce(
      BOOKING_STEP_ANNOUNCEMENT(
        step + 1,
        BOOKING_STEPS.length,
        BOOKING_STEPS[step].label,
      ),
    );
  }, [step, announce]);

  useEffect(() => {
    if (preselected.current || !servicesQuery.data) return;
    preselected.current = true;
    if (draft.service) return;
    const slug = searchParams.get("service");
    if (!slug) return;
    const match = servicesQuery.data.data.find(
      (service) => service.slug === slug,
    );
    if (match) setDraft({ service: pickService(match) });
  }, [servicesQuery.data, searchParams, draft.service, setDraft]);

  const serviceableCities = serviceableAreasQuery.data?.cities ?? [];
  const completedStepIndices = useMemo(
    () => Array.from({ length: step }, (_, index) => index),
    [step],
  );

  function patch(next: Partial<BookingWizardDraft>) {
    setDraft(next);
    setErrors((current) => {
      if (Object.keys(current).length === 0) return current;
      const cleared = { ...current };
      for (const key of Object.keys(next)) delete cleared[key];
      return cleared;
    });
  }

  function goTo(next: number) {
    setErrors({});
    setSubmitError(null);
    setStep(next);
  }

  function handleContinue() {
    setSubmitError(null);
    let nextErrors: BookingStepErrors = {};
    if (step === 0) {
      nextErrors = validateServiceStep(draft);
    } else if (step === 1) {
      nextErrors = validateDeviceStep(draft);
    } else if (step === 2) {
      nextErrors = validateScheduleStep(draft);
    } else if (step === 3) {
      if (!draft.addressId && !draft.guestAddress) {
        nextErrors = { address: BOOKING_ADDRESS_REQUIRED };
      } else if (
        draft.guestAddress &&
        !isServedCity(serviceableCities, draft.guestAddress.city)
      ) {
        nextErrors = {
          address: `${BOOKING_ADDRESS_CITY_UNSERVED(
            draft.guestAddress.city,
          )} ${BOOKING_GUEST_ADDRESS_CITY_UNSERVED}`,
        };
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setStep(step + 1);
  }

  async function handleConfirm() {
    if (confirmInFlight.current || !isSessionChecked) return;

    if (!isAuthenticated) {
      setStep(4);
      navigate(BOOKING_LOGIN_PATH, { state: { from: BOOKING_PATH } });
      return;
    }

    if (!draft.service || !draft.slot) return;
    if (!draft.addressId && !draft.guestAddress) return;

    confirmInFlight.current = true;
    setConfirming(true);
    setSubmitError(null);

    try {
      let addressId = draft.addressId;
      if (!addressId && draft.guestAddress) {
        const created = await createAddress(
          toCreateAddressData(draft.guestAddress),
        );
        addressId = created.address.id;
        setDraft({ addressId, guestAddress: null });
        void queryClient.invalidateQueries({ queryKey: queryKeys.addresses });
      }

      if (addressId === null) {
        setSubmitError({
          message: BOOKING_ADDRESS_REQUIRED,
          kind: "generic",
        });
        return;
      }

      const { booking } = await createBooking({
        service_id: draft.service.id,
        scheduled_slot_start: toUtcSlot(draft.slot.start),
        scheduled_slot_end: toUtcSlot(draft.slot.end),
        address_id: addressId,
        issue_type: draft.issueType as IssueType,
        device_type: draft.deviceType as DeviceType,
        brand: draft.brand.trim(),
        model: draft.model.trim() || null,
        problem_description: draft.problemDescription.trim(),
      });

      clearBookingWizardDraft();
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings });
      navigate(`/account/bookings/${booking.id}?booked=1`);
    } catch (error) {
      const status = getApiErrorStatus(error);
      if (status === 401) {
        handleExpiredSession();
        navigate(BOOKING_LOGIN_PATH, { state: { from: BOOKING_PATH } });
        return;
      }

      const message = userMessageFor(error, BOOKING_CONFIRM_ERROR);
      if (
        status === 422 &&
        (message === BOOKING_SLOT_CONFLICT_MESSAGE ||
          message.toLowerCase().includes("time slot"))
      ) {
        setDraft({ slot: null });
        setStep(2);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.serviceAvailability(
            draft.service.slug,
            draft.date,
          ),
        });
        setSubmitError({ message, kind: "slot" });
        return;
      }

      setSubmitError({
        message,
        kind:
          status === 422 &&
          message === BOOKING_GENDER_PREREQUISITE_MESSAGE
            ? "gender"
            : "generic",
      });
    } finally {
      confirmInFlight.current = false;
      setConfirming(false);
    }
  }

  const canConfirm =
    Boolean(draft.service) &&
    Boolean(draft.slot) &&
    (draft.addressId !== null || draft.guestAddress !== null);

  return (
    <>
      <title>{`${BOOKING_TITLE} | ${siteConfig.name}`}</title>
      <PageContainer>
        <div className="flex flex-col gap-[var(--space-2)]">
          <PageHeading>{BOOKING_TITLE}</PageHeading>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {BOOKING_INTRO}
          </p>
        </div>

      <Stepper
        steps={BOOKING_STEPS.map((item) => ({
          id: item.id,
          label: item.label,
        }))}
        currentStepIndex={step}
        completedStepIndices={completedStepIndices}
        onStepClick={goTo}
      />

      <section className="flex flex-col gap-[var(--space-4)] rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-surface-base)] p-[var(--space-5)]">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-[length:var(--font-size-lg)] font-semibold text-[var(--color-text-primary)] focus:outline-none"
        >
          {BOOKING_STEPS[step].label}
        </h2>

        {submitError && step !== 4 && (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--color-status-error)] bg-[var(--color-status-error)]/10 p-[var(--space-3)] text-sm text-[var(--color-status-error)]"
          >
            {submitError.message}
          </div>
        )}

        {step === 0 && (
          <ServiceStep
            query={servicesQuery}
            selected={draft.service}
            onSelect={(service) => patch({ service: pickService(service) })}
            error={errors.service}
          />
        )}

        {step === 1 && (
          <DeviceStep draft={draft} patch={patch} errors={errors} />
        )}

        {step === 2 && (
          <ScheduleStep draft={draft} patch={patch} errors={errors} />
        )}

        {step === 3 && (
          <AddressStep
            draft={draft}
            patch={patch}
            errors={errors}
            cities={serviceableCities}
            isAuthenticated={isAuthenticated}
            isSessionChecked={isSessionChecked}
          />
        )}

        {step === 4 && (
          <ReviewStep
            draft={draft}
            submitError={submitError}
            isAuthenticated={isAuthenticated}
            isSessionChecked={isSessionChecked}
          />
        )}

        <div className="flex flex-wrap items-center gap-[var(--space-3)] pt-[var(--space-2)]">
          {step > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => goTo(step - 1)}
            >
              {BOOKING_BACK_LABEL}
            </Button>
          )}
          {step < BOOKING_STEPS.length - 1 ? (
            <Button type="button" onClick={handleContinue}>
              {BOOKING_CONTINUE_LABEL}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => void handleConfirm()}
              isLoading={confirming}
              disabled={!isSessionChecked || !canConfirm}
            >
              {!isSessionChecked
                ? BOOKING_SESSION_PENDING_LABEL
                : confirming
                  ? BOOKING_CONFIRM_PENDING_LABEL
                  : BOOKING_CONFIRM_LABEL}
            </Button>
          )}
        </div>
      </section>
      </PageContainer>
    </>
  );
}
