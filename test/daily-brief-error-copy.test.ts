import { describe, it, expect } from "vitest";
import { describeSendError, isServerConfigurationError } from "@/src/lib/daily-brief/error-copy";

const ARABIC = /[\u0600-\u06FF]/;

describe("daily brief send errors", () => {
  it("turns provider internals into Arabic the founder can act on", () => {
    for (const raw of [
      "WhatsApp credentials missing",
      "Email provider not configured (set RESEND_API_KEY or SENDGRID_API_KEY)",
      "Telegram bot token missing",
      "WhatsApp HTTP 401",
      "no_destination_configured",
    ]) {
      const copy = describeSendError(raw);
      expect(ARABIC.test(copy), `no Arabic for: ${raw}`).toBe(true);
      expect(copy).not.toContain(raw);
    }
  });

  it("passes through an error it does not recognise instead of hiding it", () => {
    expect(describeSendError("ECONNRESET from upstream")).toBe("ECONNRESET from upstream");
  });

  it("says something when there is no error at all", () => {
    expect(ARABIC.test(describeSendError(undefined))).toBe(true);
    expect(ARABIC.test(describeSendError(""))).toBe(true);
  });

  it("knows which failures are the deployment's, not the user's", () => {
    expect(isServerConfigurationError("WhatsApp credentials missing")).toBe(true);
    expect(isServerConfigurationError("WhatsApp HTTP 401")).toBe(false);
  });
});
