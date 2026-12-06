import { describe, it, expect, vi } from "vitest";
import {
  AMBIGUITY_MARGIN,
  INTENT_CATALOG,
  INTENT_NAMES,
  decideIntent,
  heuristicIntent,
  logIntentRoute,
  nodeForIntent,
  routeIntent,
  type RouterGenerator,
} from "@/src/ai/orchestrator/intent-router";

/**
 * التوجيه يجب أن يكون قراراً واحداً متكرراً، لا نتيجة قرعة.
 *
 * نفس السؤال كان يذهب إلى financial_modeling_node مرة وإلى cfo_agent_node مرة
 * أخرى: الطلب كان نصاً حراً والقراءة كانت "أول اسم يظهر في الرد". هذه الاختبارات
 * تثبت أن القرار الآن حتمي عند نفس المرشّحين، وأن التقارب يُحسم بقاعدة معلنة،
 * وأن أي رد غير قابل للتحليل يسقط على مسار حتمي بالكلمات المفتاحية.
 */

function fakeGenerator(object: unknown): RouterGenerator {
  return vi.fn(async () => ({ result: { object } }));
}

describe("intent router", () => {
  it("gives the same node for the same question twice", async () => {
    const message = "أحتاج نموذج DCF لتقييم شركتي قبل جولة التمويل";
    const object = {
      candidates: [
        { intent: "FINANCIAL_MODELING", confidence: 0.9 },
        { intent: "CFO_AGENT", confidence: 0.2 },
      ],
      reason: "طلب DCF صريح",
    };

    const first = await routeIntent({ message }, { generate: fakeGenerator(object) });
    const second = await routeIntent({ message }, { generate: fakeGenerator(object) });

    expect(first.node).toBe("financial_modeling_node");
    expect(second.node).toBe(first.node);
    expect(second.intent).toBe(first.intent);
    expect(second.reason).toBe(first.reason);
  });

  it("makes one model call per decision", async () => {
    const generate = fakeGenerator({
      candidates: [{ intent: "GENERAL_CHAT", confidence: 0.8 }],
      reason: "دردشة",
    });
    await routeIntent({ message: "إزيك" }, { generate });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("uses the stated rule when two intents are within the ambiguity margin", async () => {
    // نفس المرشّحين بترتيبين مختلفين: النتيجة يجب أن تكون واحدة.
    const a = {
      candidates: [
        { intent: "CFO_AGENT", confidence: 0.62 },
        { intent: "FINANCIAL_MODELING", confidence: 0.58 },
      ],
      reason: "بين النمذجة المالية والتخطيط المالي",
    };
    const b = {
      candidates: [
        { intent: "FINANCIAL_MODELING", confidence: 0.58 },
        { intent: "CFO_AGENT", confidence: 0.62 },
      ],
      reason: "بين النمذجة المالية والتخطيط المالي",
    };

    const first = await routeIntent({ message: "محتاج أرقام" }, { generate: fakeGenerator(a) });
    const second = await routeIntent({ message: "محتاج أرقام" }, { generate: fakeGenerator(b) });

    expect(first.node).toBe("financial_modeling_node");
    expect(second.node).toBe(first.node);
    expect(first.reason).toContain("ambiguous");
    expect(first.reason).toContain("priority rule");
  });

  it("keeps the more specific tier when the executive agent scores higher", () => {
    const decision = decideIntent({
      candidates: [
        { intent: "CFO_AGENT", confidence: 0.60 },
        { intent: "FINANCIAL_MODELING", confidence: 0.55 },
      ],
    });
    expect(decision.intent).toBe("FINANCIAL_MODELING");
    expect(decision.reason).toContain(`within ${AMBIGUITY_MARGIN}`);
  });

  it("ignores candidate order when the winner is clear", () => {
    const one = decideIntent({
      candidates: [
        { intent: "CFO_AGENT", confidence: 0.1 },
        { intent: "FINANCIAL_MODELING", confidence: 0.95 },
      ],
    });
    const two = decideIntent({
      candidates: [
        { intent: "FINANCIAL_MODELING", confidence: 0.95 },
        { intent: "CFO_AGENT", confidence: 0.1 },
      ],
    });
    expect(one.intent).toBe("FINANCIAL_MODELING");
    expect(two.intent).toBe(one.intent);
    expect(one.reason).toContain("clear winner");
  });

  it("defaults to GENERAL_CHAT when nothing clears the confidence floor", () => {
    const decision = decideIntent({
      candidates: [
        { intent: "PITCH_DECK", confidence: 0.2 },
        { intent: "IDEA_VALIDATOR", confidence: 0.1 },
      ],
    });
    expect(decision.intent).toBe("GENERAL_CHAT");
    expect(decision.reason).toContain("low confidence");
  });

  it("falls back deterministically when the model output is unparseable", async () => {
    const broken: RouterGenerator = async () => {
      throw new Error("NoObjectGeneratedError: could not parse response");
    };
    const message = "ما هو DCF ولماذا يهم المستثمر؟";

    const first = await routeIntent({ message }, { generate: broken });
    const second = await routeIntent({ message }, { generate: broken });

    expect(first.source).toBe("heuristic");
    expect(first.intent).toBe("FINANCIAL_MODELING");
    expect(second.node).toBe(first.node);
    expect(first.reason).toContain("deterministic keyword fallback");
  });

  it("falls back when the model returns an intent outside the catalog", async () => {
    const outOfCatalog = fakeGenerator({
      candidates: [{ intent: "MARKETING_GURU", confidence: 0.99 }],
      reason: "invented id",
    });
    const route = await routeIntent({ message: "خطة تسويق" }, { generate: outOfCatalog });
    expect(route.source).toBe("heuristic");
    expect(INTENT_NAMES).toContain(route.intent);
  });

  it("keeps the keyword fallback deterministic and inside the catalog", () => {
    const messages = [
      "عايز تقييم فكرة مشروعي",
      "اكتب لي خطة عمل",
      "إيه الأخطاء الشائعة عند التأسيس؟",
      "قارن بين المنافسين",
      "عندي إرهاق من الشغل",
      "محتاج عرض استثماري للمستثمرين",
      "إزاي أحسب الضرايب في مصر؟",
      "السلام عليكم",
    ];
    for (const message of messages) {
      const first = heuristicIntent(message);
      const second = heuristicIntent(message);
      expect(second).toBe(first);
      expect(INTENT_NAMES).toContain(first);
      expect(nodeForIntent(first)).toMatch(/_node$/);
    }
  });

  it("keeps every catalog intent wired to a distinct node", () => {
    expect(INTENT_CATALOG.length).toBe(25);
    const nodes = new Set(INTENT_CATALOG.map((spec) => spec.node));
    expect(nodes.size).toBe(INTENT_CATALOG.length);
    for (const spec of INTENT_CATALOG) {
      expect(INTENT_NAMES).toContain(spec.intent);
    }
  });

  it("logs one line per decision with the node and the reason", async () => {
    const { logger } = await import("@/src/lib/logger");
    const target = logger as unknown as { info: (...args: unknown[]) => void };
    const info = vi.spyOn(target, "info").mockImplementation(() => {});
    const route = decideIntent({
      candidates: [{ intent: "PLAN_BUILDER", confidence: 0.8 }],
      modelReason: "طلب خطة",
    });
    logIntentRoute(route, { userId: "u1", messageLength: 12 });
    expect(info).toHaveBeenCalledTimes(1);
    const payload = info.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.msg).toBe("intent_routed");
    expect(payload.node).toBe("plan_builder_node");
    expect(payload.intent).toBe("PLAN_BUILDER");
    expect(String(payload.reason)).toContain("clear winner");
    expect(payload.source).toBe("model");
    info.mockRestore();
  });
});
