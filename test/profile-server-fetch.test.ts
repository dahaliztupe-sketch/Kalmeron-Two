import { describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  isAuthCode,
  profileFetchErrorCode,
  shouldRetryProfileRead,
} from "@/src/lib/auth/profile-read";
import { decideGuardAction } from "@/components/auth/guard-decision";

/**
 * Stage A: the profile comes from the server route /api/me, not from a Firestore
 * read in the browser.
 *
 * Why: ten sequential /profile loads on c7f1ce34 rendered 5 and errored 5. Every
 * failure was the client `getDoc` not returning within the 10s ceiling
 * (deadline-exceeded), then failing again on the retry. The browser never got an
 * answer; the server can, because it verifies the token and reads with Admin.
 *
 * These tests pin the mapping from a server response to a retry decision, and
 * the invariant that no gating path reads Firestore from the client any more.
 */

describe("server response to a retry decision", () => {
  it("reads the error code the route sends", () => {
    expect(profileFetchErrorCode(504, "deadline-exceeded")).toBe("deadline-exceeded");
    expect(profileFetchErrorCode(503, "unavailable")).toBe("unavailable");
    expect(profileFetchErrorCode(401, "unauthenticated")).toBe("unauthenticated");
  });

  it("falls back to the status when the body carries no code", () => {
    expect(profileFetchErrorCode(500, undefined)).toBe("unavailable");
    expect(profileFetchErrorCode(502, null)).toBe("unavailable");
    expect(profileFetchErrorCode(401, undefined)).toBe("unauthenticated");
    expect(profileFetchErrorCode(408, undefined)).toBe("deadline-exceeded");
    expect(profileFetchErrorCode(404, undefined)).toBe("http-404");
  });

  it("retries once on a server timeout or an unavailable read, never twice", () => {
    expect(shouldRetryProfileRead(profileFetchErrorCode(504, "deadline-exceeded"), 1)).toBe(true);
    expect(shouldRetryProfileRead(profileFetchErrorCode(503, "unavailable"), 1)).toBe(true);
    expect(shouldRetryProfileRead(profileFetchErrorCode(504, "deadline-exceeded"), 2)).toBe(false);
  });

  it("treats an expired session as worth one token refresh, not as a dead end", () => {
    const code = profileFetchErrorCode(401, "unauthenticated");
    expect(isAuthCode(code)).toBe(true);
    expect(shouldRetryProfileRead(code, 1)).toBe(true);
  });

  it("does not retry a request that cannot succeed as written", () => {
    expect(shouldRetryProfileRead(profileFetchErrorCode(400, undefined), 1)).toBe(false);
    expect(shouldRetryProfileRead(profileFetchErrorCode(404, undefined), 1)).toBe(false);
  });
});

describe("a failed server read still ends in a visible error, not a spinner", () => {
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

  it("shows the error in place with a retry", () => {
    expect(decideGuardAction(base)).toBe("profile-error");
  });

  it("waits, rather than erroring, while the server read is still in flight", () => {
    expect(decideGuardAction({ ...base, profileFetchFailed: false, dbUserLoading: true })).toBe("wait");
  });

  it("renders once the server returns a completed profile", () => {
    expect(
      decideGuardAction({
        ...base,
        profileFetchFailed: false,
        dbUserPresent: true,
        profileCompleted: true,
      }),
    ).toBe("render");
  });
});

describe("no gating path reads Firestore from the browser", () => {
  const ROOT = process.cwd();
  const FILES = ["contexts/AuthContext.tsx", "app/(dashboard)/profile/page.tsx"];

  it("does not call getDoc for the user document", async () => {
    for (const rel of FILES) {
      const source = await fs.readFile(path.join(ROOT, rel), "utf-8");
      expect(source, `${rel} still calls getDoc — the gate must read /api/me`).not.toMatch(/\bgetDoc\s*\(/);
    }
  });

  it("reads the gate from the server route", async () => {
    const source = await fs.readFile(path.join(ROOT, "contexts/AuthContext.tsx"), "utf-8");
    expect(source).toMatch(/"\/api\/me"/);
  });
});
