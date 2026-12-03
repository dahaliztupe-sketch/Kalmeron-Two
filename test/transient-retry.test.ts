import { describe, it, expect, vi } from "vitest";
import { isTransientModelError, withTransientRetry } from "@/src/lib/llm/transient-retry";

const noSleep = () => Promise.resolve();

describe("isTransientModelError", () => {
  it("recognises the overload answers", () => {
    expect(isTransientModelError(new Error("ApiError: code 503 - This model is currently experiencing high demand."))).toBe(true);
    expect(isTransientModelError(Object.assign(new Error("boom"), { status: 429 }))).toBe(true);
    expect(isTransientModelError(new Error("fetch failed"))).toBe(true);
  });
  it("does not swallow a real bug", () => {
    expect(isTransientModelError(new Error("invalid_request: unknown role"))).toBe(false);
    expect(isTransientModelError(Object.assign(new Error("bad"), { status: 400 }))).toBe(false);
  });
});

describe("withTransientRetry", () => {
  it("returns the first success", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    expect(await withTransientRetry(fn, { sleep: noSleep })).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries a transient failure and succeeds", async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error("high demand"), { status: 503 }))
      .mockResolvedValueOnce("ok");
    expect(await withTransientRetry(fn, { sleep: noSleep })).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("gives up after the attempts and rethrows the last error", async () => {
    const fn = vi.fn().mockRejectedValue(Object.assign(new Error("high demand"), { status: 503 }));
    await expect(withTransientRetry(fn, { sleep: noSleep, attempts: 3 })).rejects.toThrow("high demand");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does not retry a non-transient error", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("invalid_request"));
    await expect(withTransientRetry(fn, { sleep: noSleep })).rejects.toThrow("invalid_request");
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
