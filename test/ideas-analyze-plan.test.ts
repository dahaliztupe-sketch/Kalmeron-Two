import { DEFAULT_GUEST_MODEL, DEFAULT_USER_MODEL } from "@/src/lib/company/models";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const generate = vi.fn();
vi.mock("@/src/lib/gemini", () => ({ ai: { models: { generateContent: (a: unknown) => generate(a) } } }));
const quota = vi.fn();
vi.mock("@/src/lib/plan/guest-cap", () => ({ consumeGuestQuota: () => quota() }));
vi.mock("@/src/lib/firebase-admin", () => ({ adminAuth: { verifyIdToken: vi.fn() } }));
vi.mock("@/src/lib/security/rate-limit", () => ({
  rateLimit: () => ({ success: true }),
  rateLimitResponse: () => new Response("rl", { status: 429 }),
}));
vi.mock("@/src/lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { POST } from "@/app/api/ideas/analyze/route";

const plan = {
  idea: "x", verdict: "stop", verdictReason: "r",
  swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
  targetCustomer: "t", competitors: [], risks: [],
  nextSteps: [{ action: "a", days: 3, costEgp: null }],
};
const req = (body: object) =>
  new NextRequest("http://localhost/api/ideas/analyze", { method: "POST", body: JSON.stringify(body) });

describe("/api/ideas/analyze format=plan", () => {
  beforeEach(() => { generate.mockReset(); quota.mockReset(); quota.mockResolvedValue(true); });

  it("returns structured plan plus markdown when the model returns valid JSON", async () => {
    generate.mockResolvedValueOnce({ text: JSON.stringify(plan) });
    const res = await POST(req({ ideaDesc: "فكرة", format: "plan" }));
    const j = await res.json();
    expect(j.plan.verdict).toBe("stop");
    expect(j.result).toContain("## الحكم: إيقاف");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("retries once with the failure reason and returns the plan when the retry is valid", async () => {
    generate.mockResolvedValueOnce({ text: "not json" }).mockResolvedValueOnce({ text: JSON.stringify(plan) });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }))).json();
    expect(j.plan.verdict).toBe("stop");
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][0].contents).toContain("The previous answer was not valid");
  });

  it("falls back to markdown analysis when JSON is invalid twice", async () => {
    generate.mockResolvedValueOnce({ text: "not json" }).mockResolvedValueOnce({ text: "still not" }).mockResolvedValueOnce({ text: "تحليل نصي" });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }))).json();
    expect(j.plan).toBeNull();
    expect(j.result).toBe("تحليل نصي");
    // The prose has no basis labels and no verification list, so the response has
    // to say that rather than let it pass as the structured plan.
    expect(j.degraded).toBe("plan_not_structured");
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it("falls back when the plan model call throws", async () => {
    generate.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce({ text: "نص" });
    const j = await (await POST(req({ ideaDesc: "فكرة", format: "plan" }))).json();
    expect(j.result).toBe("نص");
  });

  it("keeps the old behaviour without format and still validates input", async () => {
    generate.mockResolvedValueOnce({ text: "قديم" });
    expect((await (await POST(req({ ideaDesc: "فكرة" }))).json()).result).toBe("قديم");
    expect((await POST(req({ ideaDesc: "  " }))).status).toBe(400);
  });

  it("refuses guests with 429 when the daily cap is used up, without calling the model", async () => {
    quota.mockResolvedValueOnce(false);
    const res = await POST(req({ ideaDesc: "فكرة", format: "plan" }));
    expect(res.status).toBe(429);
    expect(generate).not.toHaveBeenCalled();
  });

  it("uses the cheaper model for guests", async () => {
    generate.mockResolvedValueOnce({ text: JSON.stringify(plan) });
    await POST(req({ ideaDesc: "فكرة", format: "plan" }));
    expect(generate.mock.calls[0][0].model).toBe(DEFAULT_GUEST_MODEL);
  });
});
