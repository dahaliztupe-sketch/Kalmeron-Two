import { describe, it, expect } from "vitest";
import { decideGuardAction, type GuardInput } from "@/components/auth/guard-decision";

/**
 * A signed-in person with an intact document was bounced to /onboarding once,
 * right after a profile save. Cause: AuthContext swallowed a failed Firestore
 * read and left dbUser null, and the guard could not tell "read failed" from
 * "no profile", so it redirected as if the account were new.
 *
 * These tests pin the ordering: wait for auth, wait for the read, and only then
 * treat a completed=false answer as "not onboarded". A failed read is never an
 * answer.
 */

const base: GuardInput = {
  loading: false,
  signedIn: true,
  requireProfile: true,
  dbUserLoading: false,
  dbUserPresent: true,
  profileCompleted: true,
  profileFetchFailed: false,
  justOnboarded: false,
  signedOutPending: false,
};

describe("auth guard decision", () => {
  it("waits while sign-in itself is unresolved", () => {
    expect(decideGuardAction({ ...base, loading: true, signedIn: false })).toBe("wait");
  });

  it("sends a signed-out visitor to login", () => {
    expect(decideGuardAction({ ...base, signedIn: false, dbUserPresent: false, profileCompleted: false })).toBe("login");
  });

  it("renders public pages without waiting on a profile", () => {
    expect(decideGuardAction({ ...base, requireProfile: false, dbUserPresent: false, profileCompleted: false })).toBe("render");
  });

  it("waits while the profile read is in flight instead of assuming a new user", () => {
    expect(decideGuardAction({ ...base, dbUserLoading: true, dbUserPresent: false, profileCompleted: false })).toBe("wait");
  });

  it("never sends a person to onboarding when the profile read failed", () => {
    const action = decideGuardAction({
      ...base,
      dbUserPresent: false,
      profileCompleted: false,
      profileFetchFailed: true,
    });
    expect(action).toBe("profile-error");
    expect(action).not.toBe("onboarding");
  });

  it("still renders when a refresh fails but a completed profile is already in hand", () => {
    expect(decideGuardAction({ ...base, profileFetchFailed: true })).toBe("render");
  });

  it("sends a genuinely new account to onboarding", () => {
    expect(decideGuardAction({ ...base, profileCompleted: false })).toBe("onboarding");
  });

  it("sends an account with no document and no error to onboarding", () => {
    expect(decideGuardAction({ ...base, dbUserPresent: false, profileCompleted: false })).toBe("onboarding");
  });

  it("renders right after onboarding instead of bouncing back", () => {
    expect(decideGuardAction({ ...base, profileCompleted: false, justOnboarded: true })).toBe("render");
  });

  it("waits instead of navigating while a signed-out callback is still unsettled", () => {
    const action = decideGuardAction({ ...base, signedIn: false, signedOutPending: true });
    expect(action).toBe("wait");
    expect(action).not.toBe("login");
  });

  it("navigates to login only after the signed-out state has settled", () => {
    expect(decideGuardAction({ ...base, signedIn: false, signedOutPending: false })).toBe("login");
  });

  it("is a pure function of its input", () => {
    const input: GuardInput = { ...base, dbUserPresent: false, profileCompleted: false, profileFetchFailed: true };
    expect(decideGuardAction(input)).toBe(decideGuardAction({ ...input }));
  });
});
