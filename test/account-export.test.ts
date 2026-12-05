import { describe, it, expect, vi, beforeEach } from "vitest";

const docsByCollection: Record<string, Array<{ id: string; data: Record<string, unknown> }>> = {};
const docById: Record<string, { id: string; data: Record<string, unknown> } | null> = {};
let throwOn: string | null = null;

vi.mock("@/src/lib/firebase-admin", () => {
  const collection = (name: string) => ({
    where: () => ({
      limit: (n: number) => ({
        get: async () => {
          if (throwOn === name) throw new Error("permission denied");
          const slice = (docsByCollection[name] ?? []).slice(0, n);
          return { size: slice.length, docs: slice.map((d) => ({ id: d.id, data: () => d.data, ref: { id: d.id } })) };
        },
      }),
    }),
    doc: (id: string) => ({
      id,
      get: async () => {
        const found = docById[`${name}/${id}`] ?? null;
        return { exists: !!found, id, data: () => found?.data, listCollections: async () => [] };
      },
      listCollections: async () => [],
    }),
  });
  return { adminDb: { collection }, adminAuth: { deleteUser: async () => {} } };
});
vi.mock("@/src/lib/security/route-guard", () => ({ guardedRoute: (h: unknown) => h }));
vi.mock("@/src/lib/audit/log", () => ({ writeAudit: async () => {}, extractClientInfo: () => ({}) }));

import { GET } from "@/app/api/account/export/route";

const run = async () => {
  const res = await (GET as unknown as (a: { userId: string; req: unknown }) => Promise<Response>)({ userId: "u1", req: {} });
  return res.json() as Promise<{ data: Record<string, unknown>; truncated: string[]; failed: string[] }>;
};

describe("account data export", () => {
  beforeEach(() => {
    for (const k of Object.keys(docsByCollection)) delete docsByCollection[k];
    for (const k of Object.keys(docById)) delete docById[k];
    throwOn = null;
  });

  it("includes uploaded document chunks and the uid-keyed documents", async () => {
    docsByCollection.rag_chunks = [{ id: "c1", data: { userId: "u1", text: "chunk text" } }];
    docsByCollection.ideas = [{ id: "i1", data: { userId: "u1", title: "idea" } }];
    docById["twins/u1"] = { id: "u1", data: { company: "Acme" } };
    docById["user_credits/u1"] = { id: "u1", data: { balance: 12 } };

    const body = await run();
    expect(body.data.rag_chunks).toEqual([{ id: "c1", userId: "u1", text: "chunk text" }]);
    expect(body.data.ideas).toHaveLength(1);
    expect(body.data.twins).toEqual([{ id: "u1", company: "Acme" }]);
    expect(body.data.user_credits).toEqual([{ id: "u1", balance: 12 }]);
  });

  it("includes the consent history and the deletion attempts", async () => {
    docsByCollection.consent_events = [{ id: "ce1", data: { userId: "u1", consentType: "privacy", granted: true } }];
    docById["account_deletions/u1"] = { id: "u1", data: { status: "completed" } };
    const body = await run();
    expect(body.data.consent_events).toEqual([{ id: "ce1", userId: "u1", consentType: "privacy", granted: true }]);
    expect(body.data.account_deletions).toEqual([{ id: "u1", status: "completed" }]);
  });

  it("includes the users/{uid} document", async () => {
    docById["users/u1"] = { id: "u1", data: { email: "a@b.example" } };
    const body = await run();
    expect(body.data.users).toEqual({ users: { id: "u1", email: "a@b.example" } });
  });

  it("flags a collection it could not read instead of pretending it was empty", async () => {
    throwOn = "rag_chunks";
    const body = await run();
    expect(body.failed).toContain("rag_chunks");
  });

  it("flags a truncated collection instead of calling the copy complete", async () => {
    docsByCollection.personas = Array.from({ length: 300 }, (_, i) => ({ id: `p${i}`, data: { userId: "u1" } }));
    const body = await run();
    expect(body.truncated).toContain("personas");
  });
});
