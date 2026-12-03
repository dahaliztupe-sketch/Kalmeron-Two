import { describe, it, expect, afterEach, vi } from "vitest";
import { channelReadiness } from "@/src/lib/integrations/omnichannel";

/**
 * A delivery channel that has no credentials on the server cannot deliver.
 * The settings page used to let a founder switch one on anyway, save it, and
 * wait for a brief that would never arrive.
 */
afterEach(() => {
  vi.unstubAllEnvs();
});

function clearAll() {
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("SENDGRID_API_KEY", "");
}

describe("channel readiness", () => {
  it("reports nothing ready on a bare deployment", () => {
    clearAll();
    expect(channelReadiness()).toEqual({ whatsapp: false, telegram: false, email: false });
  });

  it("needs both WhatsApp values, not just the token", () => {
    clearAll();
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token");
    expect(channelReadiness().whatsapp).toBe(false);
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
    expect(channelReadiness().whatsapp).toBe(true);
  });

  it("accepts either email provider", () => {
    clearAll();
    vi.stubEnv("RESEND_API_KEY", "re_123");
    expect(channelReadiness().email).toBe(true);
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("SENDGRID_API_KEY", "SG.123");
    expect(channelReadiness().email).toBe(true);
  });
});
