import { describe, expect, it } from "vitest";
import {
  profileReadErrorCode,
  shouldRetryProfileRead,
} from "@/src/lib/auth/profile-read";
import { SaveTimeoutError } from "@/src/lib/firestore/save-with-retry";
import { decideGuardAction } from "@/components/auth/guard-decision";

function firestoreError(code: string): Error {
  const err = new Error(code) as Error & { code: string };
  err.code = code;
  return err;
}

describe("profileReadErrorCode", () => {
  it("reads the Firestore error code", () => {
    expect(profileReadErrorCode(firestoreError("permission-denied"))).toBe("permission-denied");
    expect(profileReadErrorCode(firestoreError("unavailable"))).toBe("unavailable");
  });

  it("maps our own read timeout to deadline-exceeded", () => {
    expect(profileReadErrorCode(new SaveTimeoutError(10_000))).toBe("deadline-exceeded");
  });

  it("returns null when there is no code to read", () => {
    expect(profileReadErrorCode(new Error("boom"))).toBeNull();
    expect(profileReadErrorCode(null)).toBeNull();
    expect(profileReadErrorCode("permission-denied")).toBeNull();
  });
});

describe("shouldRetryProfileRead", () => {
  it("retries once on permission-denied and unavailable", () => {
    expect(shouldRetryProfileRead("permission-denied", 1)).toBe(true);
    expect(shouldRetryProfileRead("unavailable", 1)).toBe(true);
  });

  it("retries once when our own timeout fired", () => {
    expect(shouldRetryProfileRead("deadline-exceeded", 1)).toBe(true);
  });

  it("never retries a second time", () => {
    expect(shouldRetryProfileRead("permission-denied", 2)).toBe(false);
    expect(shouldRetryProfileRead("unavailable", 2)).toBe(false);
  });

  it("does not retry a code that means the answer is no, or an unknown failure", () => {
    expect(shouldRetryProfileRead("invalid-argument", 1)).toBe(false);
    expect(shouldRetryProfileRead("not-found", 1)).toBe(false);
    expect(shouldRetryProfileRead(null, 1)).toBe(false);
  });
});

describe("a failed profile read never navigates", () => {
  const base = {
    loading: false,
    signedIn: true,
    requireProfile: true,
    dbUserLoading: false,
    dbUserPresent: false,
    profileCompleted: false,
    profileFetchFailed: true,
    justOnboarded: false,
    signedOutPending: false,
  };

  it("shows the error in place instead of sending the user to onboarding or login", () => {
    const action = decideGuardAction(base);
    expect(action).toBe("profile-error");
    expect(action).not.toBe("onboarding");
    expect(action).not.toBe("login");
  });

  it("keeps the error even when the profile is known but incomplete", () => {
    expect(decideGuardAction({ ...base, dbUserPresent: true })).toBe("profile-error");
  });
});
