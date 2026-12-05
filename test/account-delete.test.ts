import { describe, it, expect, vi, beforeEach } from "vitest";

const deleted: string[] = [];
const authDeleted: string[] = [];
let remaining: Record<string, number> = {};
vi.mock("@/src/lib/firebase-admin", () => ({
  adminAuth: { deleteUser: async (uid: string) => void authDeleted.push(uid) },
  adminDb: {
    collection: (c: string) => ({
      doc: (id: string) => ({ delete: async () => void deleted.push(`${c}/${id}`), path: `${c}/${id}` }),
      where: (f: string, _o: string, v: unknown) => ({
        limit: (n: number) => ({
          get: async () => {
            const k = Math.min(remaining[c] ?? 0, n);
            remaining[c] = (remaining[c] ?? 0) - k;
            const docs = Array.from({ length: k }, (_, i) => ({ ref: { delete: async () => void deleted.push(`${c}/q${i}`) } }));
            return { empty: k === 0, size: k, docs };
          },
        }),
      }),
    }),
    recursiveDelete: async (ref: { path: string }) => void deleted.push(`recursive:${ref.path}`),
  },
}));
import { deleteUserData, deleteAccountFully } from "@/src/lib/account/delete-account";

describe("account deletion executor", () => {
  beforeEach(() => { deleted.length = 0; authDeleted.length = 0; remaining = {}; });

  it("wipes data and then deletes the auth account", async () => {
    remaining = { ideas: 2 };
    const r = await deleteAccountFully("alice");
    expect(r.complete).toBe(true);
    expect(deleted).toContain("recursive:users/alice");
    expect(deleted).toContain("company_workspaces/alice");
    expect(authDeleted).toEqual(["alice"]);
  });

  it("wipes uploaded document chunks, channel registrations and the twin", async () => {
    remaining = { rag_chunks: 3, whatsapp_registrations: 1, whatsapp_conversations: 2, analytics_events: 1 };
    const r = await deleteAccountFully("dana");
    expect(r.complete).toBe(true);
    // rag_chunks holds the text of documents the user uploaded, so it must go.
    expect(deleted.filter((d) => d.startsWith("rag_chunks/"))).toHaveLength(3);
    expect(deleted).toContain("whatsapp_registrations/q0");
    expect(deleted).toContain("whatsapp_conversations/q0");
    expect(deleted).toContain("analytics_events/q0");
    // uid-keyed documents outside users/{uid}
    expect(deleted).toContain("twins/dana");
    expect(deleted).toContain("ttfv/dana");
  });

  it("keeps the financial and security ledgers", async () => {
    remaining = { rag_chunks: 1 };
    await deleteAccountFully("erin");
    for (const kept of ["credit_transactions", "fawry_orders", "audit_logs", "audit_log", "account_deletions"]) {
      expect(deleted.filter((d) => d.startsWith(`${kept}/`))).toEqual([]);
    }
  });

  it("keeps the auth account when the data wipe is incomplete", async () => {
    remaining = { ideas: 400 * 10 + 5 };
    const r = await deleteAccountFully("bob");
    expect(r.complete).toBe(false);
    expect(authDeleted).toEqual([]);
  });

  it("data-only wipe never touches the auth account", async () => {
    const r = await deleteUserData("carol");
    expect(r.complete).toBe(true);
    expect(authDeleted).toEqual([]);
  });
});
