/**
 * The Kalmeron WhatsApp number a user messages to prove they own the number
 * they registered.
 *
 * The registration flow is: the app generates a 6-digit code, the user sends it
 * from their own WhatsApp to this number, and the Twilio webhook marks the
 * registration verified. Without this number the code has nowhere to go, so the
 * UI must not pretend the connection is open.
 *
 * Set NEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBER (with country code, e.g.
 * +201234567890) to open it. Empty means the feature is not open yet.
 */
export const WHATSAPP_BUSINESS_NUMBER = (
  process.env.NEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBER ?? ""
).trim();

export const WHATSAPP_ENABLED = WHATSAPP_BUSINESS_NUMBER.length > 0;

/** Deep link that opens WhatsApp on the business number with the code ready to send. */
export function whatsappVerifyLink(code: string): string {
  const digits = WHATSAPP_BUSINESS_NUMBER.replace(/[^\d]/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(code)}`;
}
