import { describe, it, expect, vi, beforeEach } from "vitest";
import { promises as fs } from "node:fs";

/**
 * Guest chat had no daily bound.
 *
 * /api/chat enforced only the in-memory per-IP limiter, which a restart forgets
 * and a new address resets, while guest turns are paid for out of the shared
 * project budget every signed-in user draws on. The other two anonymous
 * surfaces (ideas/analyze, company/role) already had a Firestore daily cap that
 * fails closed. Chat now uses the same one.
 */

const store = vi.hoisted(() => ({ fail: false, allow: true }));

vi.mock("@/src/lib/firebase-admin", () => ({
  adminDb: {
    collection: () => ({ doc: (id: string) => ({ id }) }),
    runTransaction: async () => {
      if (store.fail) throw new Error("store unavailable");
      return store.allow;
    },
  },
}));

import { consumeGuestQuota, guestCapFor, GUEST_CAP_MESSAGES, GUEST_CHAT_DAILY_CAP } from "@/src/lib/plan/guest-cap";

beforeEach(() => {
  store.fail = false;
  store.allow = true;
});

describe("guest chat cap", () => {
  it("is a positive daily number", () => {
    expect(GUEST_CHAT_DAILY_CAP).toBeGreaterThan(0);
    expect(guestCapFor("chats")).toBe(GUEST_CHAT_DAILY_CAP);
  });

  it("stays well under the provider's daily ceiling, so a guest flood cannot eat the day", () => {
    // The project's own daily request cap is 450 of the provider's 500.
    expect(GUEST_CHAT_DAILY_CAP).toBeLessThan(450);
  });

  it("tells a guest to sign in when the day's allowance is gone", () => {
    expect(GUEST_CAP_MESSAGES.chats).toContain("سجّل الدخول");
    for (const kind of ["plans", "roles", "chats"] as const) {
      expect(GUEST_CAP_MESSAGES[kind].length).toBeGreaterThan(10);
    }
  });

  it("allows a turn while the store says there is room", async () => {
    expect(await consumeGuestQuota(new Date(), "chats")).toBe(true);
  });

  it("refuses a turn when the store cannot be read, rather than letting it through uncharged", async () => {
    store.fail = true;
    expect(await consumeGuestQuota(new Date(), "chats")).toBe(false);
  });

  it("refuses a turn when the counter is full", async () => {
    store.allow = false;
    expect(await consumeGuestQuota(new Date(), "chats")).toBe(false);
  });
});

describe("the chat route applies it before any model work", () => {
  it("consumes the guest cap after auth and before the turn starts", async () => {
    const route = await fs.readFile("app/api/chat/route.ts", "utf8");
    const authReject = route.indexOf("Invalid or expired token");
    const cap = route.indexOf("consumeGuestQuota(new Date(), 'chats', guestIdentity(req))");
    const model = route.indexOf("startTurnCost(");
    expect(authReject).toBeGreaterThan(-1);
    expect(cap).toBeGreaterThan(authReject);
    expect(model).toBeGreaterThan(cap);
  });

  it("answers 429 with the guest_cap code, so the client can offer sign-in", async () => {
    const route = await fs.readFile("app/api/chat/route.ts", "utf8");
    expect(route).toMatch(/error: 'guest_cap'/);
    expect(route).toMatch(/status: 429/);
  });
});
