import { DEFAULT_GUEST_MODEL, DEFAULT_USER_MODEL } from "@/src/lib/company/models";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const generate = vi.fn();
vi.mock("@/src/lib/gemini", () => ({ ai: { models: { generateContent: (a: unknown) => generate(a) } } }));
const quota = vi.fn();
vi.mock("@/src/lib/plan/guest-cap", () => ({ consumeGuestQuota: () => quota(), guestIdentity: () => "test-identity" }));
const verifyIdToken = vi.fn();
vi.mock("@/src/lib/firebase-admin", () => ({ adminAuth: { verifyIdToken: (t: string) => verifyIdToken(t) } }));
vi.mock("@/src/lib/security/rate-limit", () => ({
  rateLimit: () => ({ success: true }),
  rateLimitResponse: () => new Response("rl", { status: 429 }),
}));
vi.mock("@/src/lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { POST } from "@/app/api/ideas/analyze/route";

/** The full plan shape: what a signed-in user gets. */
const fullPlan = {
  idea: "x", verdict: "stop", verdictReason: "r",
  swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
  targetCustomer: "t", competitors: [], risks: [],
  nextSteps: [{ action: "a", days: 3, costEgp: null }],
};

/** The compact shape guests get: five short fields, same honesty rules. */
const compactPlan = {
  verdict: "refine",
  verdictReason: "الفكرة تحتاج تحققاً من الطلب قبل البناء.",
  risks: [{ text: "لا يوجد دليل على الطلب", basis: "needs_check" }],
  toVerify: ["هل يدفع التجار مقدماً؟"],
  nextSteps: [{ action: "اعمل 20 مقابلة عميل", days: 14 }],
};

const req = (body: object, token?: string) =>
  new NextRequest("http://localhost/api/ideas/analyze", {
    method: "POST",
    body: JSON.stringify(body),
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

describe("/api/ideas/analyze format=plan (signed in)", () => {
  beforeEach(() => {
    generate.mockReset();
    quota.mockReset();
    quota.mockResolvedValue(true);
    verifyIdToken.mockReset();
    verifyIdToken.mockResolvedValue({ uid: "u1" });
  });

  it("returns structured plan plus markdown when the model returns valid JSON", async () => {
    generate.mockResolvedValueOnce({ text: JSON.stringify(fullPlan) });
    const res = await POST(req({ ideaDesc: "فكرة", format: "plan" }, "token"));
    const j = await res.json();
    expect(j.plan.verdict).toBe("stop");
    expect(j.result).toContain("## الحكم: إيقاف");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("retries once with the failure reason and returns the plan when the retry is valid", async () => {
    generate.mockResolvedValueOnce({ text: "not json" }).mockResolvedValueOnce({ text: JSON.stringify(fullPlan) });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }, "token"))).json();
    expect(j.plan.verdict).toBe("stop");
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][0].contents).toContain("The previous answer was not valid");
  });

  it("falls back to markdown analysis when JSON is invalid three times", async () => {
    generate
      .mockResolvedValueOnce({ text: "not json" })
      .mockResolvedValueOnce({ text: "still not" })
      .mockResolvedValueOnce({ text: "nope" })
      .mockResolvedValueOnce({ text: "تحليل نصي" });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }, "token"))).json();
    expect(j.plan).toBeNull();
    expect(j.result).toBe("تحليل نصي");
    // The prose has no basis labels and no verification list, so the response has
    // to say that rather than let it pass as the structured plan.
    expect(j.degraded).toBe("plan_not_structured");
    expect(generate).toHaveBeenCalledTimes(4);
  });

  it("falls back when the plan model call throws", async () => {
    generate.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce({ text: "نص" });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }, "token"))).json();
    expect(j.result).toBe("نص");
  });

  it("uses the pro model for signed-in users", async () => {
    generate.mockResolvedValueOnce({ text: JSON.stringify(fullPlan) });
    await POST(req({ ideaDesc: "فكرة", format: "plan" }, "token"));
    expect(generate.mock.calls[0][0].model).toBe(DEFAULT_USER_MODEL);
  });
});

describe("/api/ideas/analyze format=plan (guest, compact shape)", () => {
  beforeEach(() => {
    generate.mockReset();
    quota.mockReset();
    quota.mockResolvedValue(true);
  });

  it("accepts the compact shape and maps it into a full plan", async () => {
    generate.mockResolvedValueOnce({ text: JSON.stringify(compactPlan) });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }))).json();
    expect(j.compact).toBe(true);
    expect(j.plan.verdict).toBe("refine");
    expect(j.plan.risks).toHaveLength(1);
    // The full-plan sections the compact shape does not ask for come back empty,
    // not invented.
    expect(j.plan.swot.strengths).toEqual([]);
    expect(j.plan.competitors).toEqual([]);
    // The verification links survive the smaller shape.
    expect(j.verification[0].url).toContain("google.com/search");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("asks for the compact keys, not the full plan", async () => {
    generate.mockResolvedValueOnce({ text: JSON.stringify(compactPlan) });
    await POST(req({ ideaDesc: "فكرة", format: "plan" }));
    const prompt = generate.mock.calls[0][0].contents as string;
    expect(prompt).toContain('"toVerify"');
    expect(prompt).not.toContain('"swot"');
  });

  it("retries once when the compact JSON is invalid, then succeeds", async () => {
    generate.mockResolvedValueOnce({ text: "not json" }).mockResolvedValueOnce({ text: JSON.stringify(compactPlan) });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }))).json();
    expect(j.plan.verdict).toBe("refine");
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("falls back to prose with the degraded flag when the compact shape fails twice", async () => {
    generate
      .mockResolvedValueOnce({ text: "not json" })
      .mockResolvedValueOnce({ text: "still not" })
      .mockResolvedValueOnce({ text: "تحليل نصي" });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }))).json();
    expect(j.plan).toBeNull();
    expect(j.result).toBe("تحليل نصي");
    expect(j.degraded).toBe("plan_not_structured");
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it("constrains the first guest attempt with a JSON Schema", async () => {
    generate.mockResolvedValueOnce({ text: JSON.stringify(compactPlan) });
    await POST(req({ ideaDesc: "فكرة", format: "plan" }));
    const cfg = generate.mock.calls[0][0].config as Record<string, unknown>;
    expect(cfg.responseMimeType).toBe("application/json");
    const schema = cfg.responseJsonSchema as { required: string[] };
    expect(schema.required).toEqual(["verdict", "verdictReason", "risks", "toVerify", "scores", "estimates", "nextSteps"]);
  });

  it("drops the schema and retries when the schema-constrained call fails", async () => {
    generate
      .mockRejectedValueOnce(new Error("schema rejected"))
      .mockResolvedValueOnce({ text: JSON.stringify(compactPlan) });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }))).json();
    expect(j.plan.verdict).toBe("refine");
    expect(generate).toHaveBeenCalledTimes(2);
    const retryCfg = generate.mock.calls[1][0].config as Record<string, unknown>;
    expect(retryCfg.responseJsonSchema).toBeUndefined();
  });

  it("recovers a JSON object wrapped in prose instead of falling back", async () => {
    generate.mockResolvedValueOnce({ text: "إليك التحليل:\n```json\n" + JSON.stringify(compactPlan) + "\n```" });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }))).json();
    expect(j.compact).toBe(true);
    expect(j.plan.verdict).toBe("refine");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("uses the cheaper model for guests", async () => {
    generate.mockResolvedValueOnce({ text: JSON.stringify(compactPlan) });
    await POST(req({ ideaDesc: "فكرة", format: "plan" }));
    expect(generate.mock.calls[0][0].model).toBe(DEFAULT_GUEST_MODEL);
  });

  it("refuses guests with 429 when the daily cap is used up, without calling the model", async () => {
    quota.mockResolvedValueOnce(false);
    const res = await POST(req({ ideaDesc: "فكرة", format: "plan" }));
    expect(res.status).toBe(429);
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("/api/ideas/analyze without format", () => {
  beforeEach(() => {
    generate.mockReset();
    quota.mockReset();
    quota.mockResolvedValue(true);
  });

  it("keeps the old behaviour and still validates input", async () => {
    generate.mockResolvedValueOnce({ text: "قديم" });
    expect((await (await POST(req({ ideaDesc: "فكرة" }))).json()).result).toBe("قديم");
    expect((await POST(req({ ideaDesc: "  " }))).status).toBe(400);
  });
});
