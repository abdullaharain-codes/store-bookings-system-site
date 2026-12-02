import { beforeEach, describe, expect, it } from "vitest";
import {
  BOOKING_WIZARD_STORAGE_KEY,
  clearBookingWizardDraft,
  createInitialBookingDraft,
  useBookingWizardStore,
} from "./booking-wizard-store";

describe("booking wizard store", () => {
  beforeEach(() => {
    clearBookingWizardDraft();
  });

  it("starts at step 1 with an empty draft", () => {
    const state = useBookingWizardStore.getState();

    expect(state.step).toBe(0);
    expect(state.draft).toEqual(createInitialBookingDraft());
    expect(state.draft.service).toBeNull();
    expect(state.draft.issueType).toBe("");
    expect(state.draft.model).toBe("");
    expect(state.draft.problemDescription).toBe("");
    expect(state.draft.addressId).toBeNull();
    expect(state.draft.guestAddress).toBeNull();
  });

  it("merges draft patches without dropping earlier fields", () => {
    const { setDraft } = useBookingWizardStore.getState();

    setDraft({ brand: "Dell" });
    setDraft({ model: "XPS 13", problemDescription: "Screen flickers." });

    expect(useBookingWizardStore.getState().draft).toMatchObject({
      brand: "Dell",
      model: "XPS 13",
      problemDescription: "Screen flickers.",
    });
  });

  it("persists the draft and current step into sessionStorage", () => {
    const { setDraft, setStep } = useBookingWizardStore.getState();

    setDraft({
      brand: "Dell",
      issueType: "hardware",
      deviceType: "laptop",
    });
    setStep(2);

    const raw = window.sessionStorage.getItem(BOOKING_WIZARD_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string)).toMatchObject({
      step: 2,
      draft: {
        brand: "Dell",
        issueType: "hardware",
        deviceType: "laptop",
      },
    });
  });

  it("clamps the step to the five wizard steps", () => {
    const { setStep } = useBookingWizardStore.getState();

    setStep(-4);
    expect(useBookingWizardStore.getState().step).toBe(0);

    setStep(99);
    expect(useBookingWizardStore.getState().step).toBe(4);
  });

  it("clears both the in-memory state and sessionStorage", () => {
    const { setDraft, setStep } = useBookingWizardStore.getState();
    setDraft({ brand: "Dell" });
    setStep(4);

    clearBookingWizardDraft();

    expect(window.sessionStorage.getItem(BOOKING_WIZARD_STORAGE_KEY)).toBeNull();
    expect(useBookingWizardStore.getState().step).toBe(0);
    expect(useBookingWizardStore.getState().draft).toEqual(
      createInitialBookingDraft(),
    );
  });

  it("ignores malformed persisted JSON instead of crashing", () => {
    window.sessionStorage.setItem(BOOKING_WIZARD_STORAGE_KEY, "{not json");

    expect(() => clearBookingWizardDraft()).not.toThrow();
    expect(useBookingWizardStore.getState().draft).toEqual(
      createInitialBookingDraft(),
    );
  });
});
