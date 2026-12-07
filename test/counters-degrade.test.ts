import { describe, it, expect } from "vitest";
import { takeProjectRequest, type ProjectUsageStore } from "@/src/lib/llm/project-budget";
import { reserveTurns, type TurnStore } from "@/src/lib/llm/turn-budget";

/**
 * A slow store used to exempt the request entirely.
 *
 * Both daily counters returned "allowed, nothing counted" when the store read
 * took over their deadline, so every cold start (Firebase init on a fresh
 * instance) was an unenforced cap, and the exemption was silent. The rule now:
 * a store failure still costs something. The request is counted in the
 * instance's memory and can be refused when that local count reaches the cap,
 * and the result says `degraded: true` so the caller can log it.
 *
 * It deliberately does not fail closed for an authenticated turn: a store
 * hiccup must not become an outage for a paying user. Guests are refused
 * earlier, by the fail-closed guest cap (see test/guest-chat-cap.test.ts).
 */

const failingProjectStore: ProjectUsageStore = {
  async read() {
    throw new Error("ledger_timeout");
  },
  async increment() {
    throw new Error("ledger_timeout");
  },
};

const failingTurnStore: TurnStore = {
  async read() {
    throw new Error("turn_store_timeout");
  },
  async increment() {
    throw new Error("turn_store_timeout");
  },
};

describe("project budget when the store fails", () => {
  const now = new Date("2026-11-02T09:00:00Z");

  it("counts the request instead of exempting it, and says it degraded", async () => {
    const first = await takeProjectRequest({ store: failingProjectStore, cap: 2, now });
    expect(first.allowed).toBe(true);
    expect(first.degraded).toBe(true);
    expect(first.store).toBe("memory");
    expect(first.used).toBe(1);
  });

  it("keeps counting until the local cap refuses, so the failure is not a free pass", async () => {
    const second = await takeProjectRequest({ store: failingProjectStore, cap: 2, now });
    const third = await takeProjectRequest({ store: failingProjectStore, cap: 2, now });
    expect(second.allowed).toBe(true);
    expect(second.used).toBe(2);
    expect(third.allowed).toBe(false);
    expect(third.degraded).toBe(true);
  });
});

describe("monthly turn budget when the store fails", () => {
  const now = new Date("2026-11-03T09:00:00Z");

  it("charges the turn in memory rather than letting it through uncharged", async () => {
    const first = await reserveTurns({ userId: "degrade-user", turns: 1, limit: 2, store: failingTurnStore, now });
    expect(first.allowed).toBe(true);
    expect(first.degraded).toBe(true);
    expect(first.store).toBe("memory");
    expect(first.remaining).toBe(1);
  });

  it("refuses once the local count reaches the limit", async () => {
    const second = await reserveTurns({ userId: "degrade-user", turns: 1, limit: 2, store: failingTurnStore, now });
    const third = await reserveTurns({ userId: "degrade-user", turns: 1, limit: 2, store: failingTurnStore, now });
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
  });

  it("never reports a silent exemption: a degraded result still carries a cause", async () => {
    const result = await reserveTurns({ userId: "degrade-cause", turns: 1, limit: 5, store: failingTurnStore, now });
    expect(result.degraded).toBe(true);
    expect(result.degradedCause).toContain("turn_store_timeout");
  });
});
