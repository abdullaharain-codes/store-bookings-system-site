import { create } from "zustand";
import type { AvailabilitySlot, DeviceType, IssueType } from "@ecommerce/api-client";
import type { AddressFormValues } from "../checkout/address-form-validation";

/**
 * The booking wizard draft (B5-1).
 *
 * Persisted to sessionStorage on every field/step change so a guest can leave
 * for /login and come back to the exact same review screen. It deliberately
 * contains NO side effects: nothing is created until the user clicks Confirm
 * after the session is restored.
 */

export interface BookingServicePick {
  id: number;
  name: string;
  slug: string;
  price_min: string;
  price_max: string;
  duration_minutes: number;
}

export interface BookingWizardDraft {
  service: BookingServicePick | null;
  issueType: IssueType | "";
  deviceType: DeviceType | "";
  brand: string;
  model: string;
  problemDescription: string;
  date: string;
  slot: AvailabilitySlot | null;
  timezone: string;
  addressId: number | null;
  /** Guest-only draft address, created on the first explicit Confirm click. */
  guestAddress: AddressFormValues | null;
}

export const BOOKING_WIZARD_STORAGE_KEY = "techfix.booking-wizard.v1";
export const BOOKING_WIZARD_STEP_COUNT = 5;

export function createInitialBookingDraft(): BookingWizardDraft {
  return {
    service: null,
    issueType: "",
    deviceType: "",
    brand: "",
    model: "",
    problemDescription: "",
    date: "",
    slot: null,
    timezone: "",
    addressId: null,
    guestAddress: null,
  };
}

function clampStep(step: number): number {
  if (!Number.isFinite(step)) return 0;
  return Math.min(
    Math.max(Math.floor(step), 0),
    BOOKING_WIZARD_STEP_COUNT - 1,
  );
}

interface PersistedWizard {
  draft: BookingWizardDraft;
  step: number;
}

function readPersisted(): PersistedWizard | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(BOOKING_WIZARD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedWizard> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.draft || typeof parsed.draft !== "object") return null;
    return {
      draft: {
        ...createInitialBookingDraft(),
        ...(parsed.draft as Partial<BookingWizardDraft>),
      },
      step: clampStep(Number(parsed.step ?? 0)),
    };
  } catch {
    return null;
  }
}

function writePersisted(draft: BookingWizardDraft, step: number): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      BOOKING_WIZARD_STORAGE_KEY,
      JSON.stringify({ draft, step }),
    );
  } catch {
    // A blocked storage must not break the wizard; the in-memory state remains.
  }
}

function removePersisted(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(BOOKING_WIZARD_STORAGE_KEY);
  } catch {
    // ignore
  }
}

interface BookingWizardState {
  draft: BookingWizardDraft;
  step: number;
  setDraft: (patch: Partial<BookingWizardDraft>) => void;
  setStep: (step: number) => void;
  clear: () => void;
}

const initial = readPersisted();

export const useBookingWizardStore = create<BookingWizardState>((set, get) => ({
  draft: initial?.draft ?? createInitialBookingDraft(),
  step: initial?.step ?? 0,
  setDraft: (patch) => {
    const draft = { ...get().draft, ...patch };
    writePersisted(draft, get().step);
    set({ draft });
  },
  setStep: (step) => {
    const next = clampStep(step);
    writePersisted(get().draft, next);
    set({ step: next });
  },
  clear: () => {
    removePersisted();
    set({ draft: createInitialBookingDraft(), step: 0 });
  },
}));

/** Reset both memory and sessionStorage (tests, and after a successful booking). */
export function clearBookingWizardDraft(): void {
  useBookingWizardStore.getState().clear();
}
