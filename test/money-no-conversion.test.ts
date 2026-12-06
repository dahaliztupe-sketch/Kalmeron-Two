import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import { CURRENCY_LABEL_AR, formatCurrency } from "@/src/lib/format/currency";
import {
  EGP_PER_USD,
  costCurrencyName,
  formatCostFromUsd,
  formatCostTextFromUsd,
} from "@/src/lib/billing/money";

/**
 * Money is never converted between currencies without a rate the user gave.
 *
 * A rate derived from the price pair of two plans is not an exchange rate: a
 * localised price can be a deliberate price, not a conversion. Shipping that
 * derivation would have applied a possibly 40%-wrong multiplier to every money
 * figure in the product. With no rate, the cost is shown in the currency the
 * provider bills in, with that currency named.
 */

describe("cost display without a rate", () => {
  it("has no rate until the user supplies one", () => {
    expect(EGP_PER_USD).toBeNull();
  });

  it("shows the provider's currency and names it", () => {
    const view = formatCostFromUsd(0.42);
    expect(view.currency).toBe("USD");
    expect(view.currencyName).toBe(CURRENCY_LABEL_AR.USD);
    expect(view.text).toBe(formatCurrency(0.42, { currency: "USD", locale: "ar", fractionDigits: 2 }));
  });

  it("does not convert: no EGP figure appears while the rate is empty", () => {
    const text = formatCostTextFromUsd(1);
    expect(text).not.toContain("ج.م");
    expect(costCurrencyName()).toBe(CURRENCY_LABEL_AR.USD);
  });

  it("renders an unknown cost as a dash, never NaN", () => {
    expect(formatCostTextFromUsd(Number.NaN)).toBe("—");
  });
});

describe("the rate is one config value", () => {
  it("is written once, in money.ts, and nowhere as a derived number", async () => {
    const roots = ["app", "src", "components"];
    const hits: string[] = [];
    async function walk(dir: string): Promise<void> {
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
          await walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          if (full === path.join("src", "lib", "billing", "money.ts")) continue;
          const source = await fs.readFile(full, "utf8");
          // A value assigned to the rate, anywhere outside its single home.
          if (/EGP_PER_USD\s*(?::[^=]*)?=\s*[0-9(]/.test(source)) hits.push(full);
          // The price pair that must never be read as a rate.
          if (/\b199\s*\/\s*7\b|\b7\s*\/\s*199\b/.test(source)) hits.push(`${full} (derived rate)`);
        }
      }
    }
    for (const root of roots) await walk(root);
    expect(hits).toEqual([]);
  });
});
