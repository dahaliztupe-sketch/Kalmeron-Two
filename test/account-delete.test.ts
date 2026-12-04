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
