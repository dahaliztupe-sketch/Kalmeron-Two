import { describe, it, expect } from "vitest";
import {
  PROFILE_READ_TIMEOUT_MS,
  resolveProfileLoadState,
} from "@/app/(dashboard)/profile/profile-load-state";

/**
 * /profile showed "جاري تحميل بياناتك..." forever: the effect returned early
 * when there was no uid or no Firestore handle without clearing `loading`, and
 * the Firestore read had no time bound. These tests pin the invariant the page
 * was missing: loading is never the terminal state.
 */
describe("profile load state", () => {
  it("shows an error, not a spinner, when there is no session handle", () => {
    const state = resolveProfileLoadState({ loading: true, hasSession: false, error: "" });
    expect(state).toBe("error-session");
    expect(state).not.toBe("loading");
  });

  it("shows the read error even while the loading flag is still set", () => {
    const state = resolveProfileLoadState({ loading: true, hasSession: true, error: "read" });
    expect(state).toBe("error-read");
    expect(state).not.toBe("loading");
  });

  it("keeps the spinner only while a read with a session is in flight", () => {
    expect(resolveProfileLoadState({ loading: true, hasSession: true, error: "" })).toBe("loading");
  });

  it("renders the form once the read has settled", () => {
    expect(resolveProfileLoadState({ loading: false, hasSession: true, error: "" })).toBe("ready");
  });

  it("never reports ready without a session", () => {
    expect(resolveProfileLoadState({ loading: false, hasSession: false, error: "" })).toBe("error-session");
  });

  it("bounds the read with a real timeout", () => {
    expect(Number.isFinite(PROFILE_READ_TIMEOUT_MS)).toBe(true);
    expect(PROFILE_READ_TIMEOUT_MS).toBeGreaterThan(0);
    expect(PROFILE_READ_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
  });
});
