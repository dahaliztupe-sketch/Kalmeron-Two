import { describe, it, expect } from "vitest";
import { ENTERPRISE_DEPARTMENTS } from "@/src/ai/organization/enterprise/hierarchy";
import { capabilityLabel, capabilityLabels } from "@/src/lib/departments/capability-labels";

/**
 * Capability ids are English data. What a founder reads has to be Arabic, and
 * the department pages printed the raw ids ("process-optimization") until this
 * map existed. A capability added to the hierarchy without a label fails here
 * instead of reaching the screen.
 */
const ARABIC = /[\u0600-\u06FF]/;

describe("capability labels", () => {
  it("labels every capability in the hierarchy", () => {
    const unlabelled = new Set<string>();
    for (const dept of Object.values(ENTERPRISE_DEPARTMENTS)) {
      for (const cap of dept.capabilities) {
        const label = capabilityLabel(cap);
        if (!label || !ARABIC.test(label)) unlabelled.add(cap);
      }
    }
    expect([...unlabelled], `no Arabic label for: ${[...unlabelled].join(", ")}`).toEqual([]);
  });

  it("drops unlabelled ids instead of leaking them", () => {
    expect(capabilityLabels(["security", "not-a-real-capability"])).toEqual(["الأمن"]);
  });
});
