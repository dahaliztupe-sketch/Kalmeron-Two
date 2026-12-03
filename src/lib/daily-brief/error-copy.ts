/**
 * What to tell a founder when a delivery channel fails.
 *
 * The send endpoint returns the provider's own message ("WhatsApp credentials
 * missing", "Email provider not configured (set RESEND_API_KEY or
 * SENDGRID_API_KEY)"). That is useful to whoever runs the deployment and
 * useless to the person reading it in Arabic. Known failures get a plain
 * Arabic sentence; anything unrecognised is passed through unchanged rather
 * than hidden.
 */
const KNOWN: Array<{ match: RegExp; message: string }> = [
  {
    match: /whatsapp credentials missing/i,
    message: "قناة واتساب غير مهيّأة على السيرفر بعد، فمفيش رسالة تقدر تخرج منها.",
  },
  {
    match: /telegram bot token missing/i,
    message: "قناة تليجرام غير مهيّأة على السيرفر بعد.",
  },
  {
    match: /email provider not configured/i,
    message: "قناة البريد غير مهيّأة على السيرفر بعد، فالإرسال بالإيميل مش شغّال.",
  },
  {
    match: /whatsapp http 4\d\d/i,
    message: "واتساب رفض الرسالة. راجع إن الرقم مسجّل ومفعّل على القناة.",
  },
  {
    match: /resend http 4\d\d|sendgrid http 4\d\d/i,
    message: "مزوّد البريد رفض الرسالة. راجع عنوان المرسل وصلاحية المفتاح.",
  },
  {
    match: /no_destination_configured/i,
    message: "فعّل قناة واكتب عنوانها أو رقمها الأول، ثم أعد المحاولة.",
  },
];

export function describeSendError(error?: string | null): string {
  const raw = (error ?? "").trim();
  if (!raw) return "كل القنوات رجعت بفشل من غير سبب واضح. جرّب تاني أو راجع الإعدادات.";
  for (const { match, message } of KNOWN) {
    if (match.test(raw)) return message;
  }
  return raw;
}

/** True when the failure is a deployment setting, not something the user can fix. */
export function isServerConfigurationError(error?: string | null): boolean {
  const raw = (error ?? "").trim();
  return /credentials missing|not configured|bot token missing/i.test(raw);
}
