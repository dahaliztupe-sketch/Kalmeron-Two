import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The global guest ceiling bounds the day's spend but not who spends it: one
 * visitor reloading the demo can take the whole allowance and lock every other
 * guest out until midnight. These tests cover the second key that sits in front
 * of the ceiling, one document per identity per day.
 */

const db = vi.hoisted(() => {
  const docs = new Map<string, number>();
  const state = { docs, fail: false };
  return state;
});

vi.mock("@/src/lib/firebase-admin", () => ({
  adminDb: {
    collection: () => ({ doc: (id: string) => ({ id }) }),
    runTransaction: async (fn: (tx: unknown) => Promise<boolean>) => {
      if (db.fail) throw new Error("store unavailable");
      const tx = {
        get: async (ref: { id: string }) => ({
          exists: db.docs.has(ref.id),
          data: () => ({ count: db.docs.get(ref.id) }),
        }),
        set: (ref: { id: string }, data: { count: number }) => {
          db.docs.set(ref.id, data.count);
        },
      };
      return fn(tx);
    },
  },
}));

import {
  consumeGuestQuota,
  guestIdentity,
  GUEST_DAILY_CAP,
  GUEST_ROLE_DAILY_CAP,
  GUEST_CHAT_DAILY_CAP,
  GUEST_PLAN_IDENTITY_CAP,
  GUEST_ROLE_IDENTITY_CAP,
  GUEST_CHAT_IDENTITY_CAP,
} from "@/src/lib/plan/guest-cap";

const day = new Date("2026-12-07T09:00:00Z");

beforeEach(() => {
  db.docs.clear();
  db.fail = false;
});

describe("guest identity cap", () => {
  it("stops one identity at its own cap while the shared ceiling still has room", async () => {
    let allowed = 0;
    for (let i = 0; i < GUEST_PLAN_IDENTITY_CAP + 3; i += 1) {
      if (await consumeGuestQuota(day, "plans", "identity-a")) allowed += 1;
    }
    expect(allowed).toBe(GUEST_PLAN_IDENTITY_CAP);
    const shared = [...db.docs.entries()].find(([k]) => k === "guest_plans_2026-12-07");
    expect(shared?.[1]).toBe(GUEST_PLAN_IDENTITY_CAP);
  });

  it("leaves the rest of the day's allowance for a different identity", async () => {
    for (let i = 0; i < GUEST_PLAN_IDENTITY_CAP; i += 1) {
      await consumeGuestQuota(day, "plans", "identity-a");
    }
    expect(await consumeGuestQuota(day, "plans", "identity-a")).toBe(false);
    expect(await consumeGuestQuota(day, "plans", "identity-b")).toBe(true);
  });

  it("keeps the shared ceiling as the outer bound across many identities", async () => {
    let allowed = 0;
    const identities = Math.ceil(GUEST_DAILY_CAP / GUEST_PLAN_IDENTITY_CAP) + 3;
    for (let i = 0; i < identities; i += 1) {
      for (let j = 0; j < GUEST_PLAN_IDENTITY_CAP; j += 1) {
        if (await consumeGuestQuota(day, "plans", `identity-${i}`)) allowed += 1;
      }
    }
    expect(allowed).toBe(GUEST_DAILY_CAP);
  });

  it("applies only the shared ceiling when there is no identity", async () => {
    let allowed = 0;
    for (let i = 0; i < GUEST_DAILY_CAP + 1; i += 1) {
      if (await consumeGuestQuota(day, "plans", null)) allowed += 1;
    }
    expect(allowed).toBe(GUEST_DAILY_CAP);
  });

  it("keeps every identity cap strictly below the shared one", () => {
    expect(GUEST_PLAN_IDENTITY_CAP).toBeLessThan(GUEST_DAILY_CAP);
    expect(GUEST_ROLE_IDENTITY_CAP).toBeLessThan(GUEST_ROLE_DAILY_CAP);
    expect(GUEST_CHAT_IDENTITY_CAP).toBeLessThan(GUEST_CHAT_DAILY_CAP);
  });

  it("counts identities separately per surface", async () => {
    for (let i = 0; i < GUEST_ROLE_IDENTITY_CAP; i += 1) {
      expect(await consumeGuestQuota(day, "roles", "identity-a")).toBe(true);
    }
    expect(await consumeGuestQuota(day, "roles", "identity-a")).toBe(false);
    expect(await consumeGuestQuota(day, "plans", "identity-a")).toBe(true);
  });

  it("refuses when the counter store is down, with or without an identity", async () => {
    db.fail = true;
    expect(await consumeGuestQuota(day, "plans", "identity-a")).toBe(false);
    expect(await consumeGuestQuota(day, "plans", null)).toBe(false);
  });
});

describe("guestIdentity", () => {
  const req = (headers: Record<string, string>) => ({
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
  });

  it("gives the same key for the same address and different keys for different ones", () => {
    const a = guestIdentity(req({ "x-forwarded-for": "41.32.10.5" }));
    const b = guestIdentity(req({ "x-forwarded-for": "41.32.10.5" }));
    const c = guestIdentity(req({ "x-forwarded-for": "41.32.10.6" }));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(16);
  });

  it("uses the first address in a forwarded chain and falls back to x-real-ip", () => {
    expect(guestIdentity(req({ "x-forwarded-for": "41.32.10.5, 10.0.0.1" }))).toBe(
      guestIdentity(req({ "x-forwarded-for": "41.32.10.5" })),
    );
    expect(guestIdentity(req({ "x-real-ip": "41.32.10.5" }))).toBe(
      guestIdentity(req({ "x-forwarded-for": "41.32.10.5" })),
    );
  });

  it("returns null when there is no address to key on", () => {
    expect(guestIdentity(req({}))).toBeNull();
  });
});
