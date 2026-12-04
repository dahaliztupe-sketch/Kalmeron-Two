"use client";

import { useState } from "react";
import { Send, CheckCircle2, Loader2 } from "lucide-react";

export function FeedbackForm({ page = "/feedback" }: { page?: string }) {
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [note, setNote] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 10) {
      setState("error");
      setNote("اكتب ملاحظة من 10 أحرف على الأقل");
      return;
    }
    setState("loading");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message: message.trim(),
          email: email.trim() || undefined,
          page,
          locale: "ar",
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setState("success");
        setNote(data.message || "وصلتنا ملاحظتك، شكراً!");
        setMessage("");
        setEmail("");
      } else {
        setState("error");
        setNote(
          data.error === "invalid_email"
            ? "البريد الإلكتروني غير صحيح"
            : data.error === "invalid_message"
              ? "الملاحظة قصيرة جداً أو طويلة جداً"
              : "حدث خطأ، حاول مرة أخرى"
        );
      }
    } catch {
      setState("error");
      setNote("تعذّر الاتصال، حاول مرة أخرى");
    }
  };

  if (state === "success") {
    return (
      <div className="flex items-start gap-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-6 text-emerald-300">
        <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-medium">{note}</p>
          <button
            onClick={() => setState("idle")}
            className="text-xs underline mt-2 text-emerald-400 hover:text-emerald-200"
          >
            إرسال ملاحظة أخرى
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="feedback-message" className="block text-sm font-medium mb-2">
          ملاحظتك
        </label>
        <textarea
          id="feedback-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={5}
          maxLength={4000}
          placeholder="ما الذي يعمل جيداً؟ ما الذي كسر؟ ما الذي تتمنى وجوده؟"
          className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-blue-500/50"
          required
        />
      </div>
      <div>
        <label htmlFor="feedback-email" className="block text-sm font-medium mb-2">
          بريدك الإلكتروني <span className="text-neutral-500 font-normal">(اختياري — فقط إذا أردت أن نتمكن من الرد)</span>
        </label>
        <input
          id="feedback-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          dir="ltr"
          className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-blue-500/50 text-left"
        />
      </div>
      {state === "error" && (
        <p className="text-sm text-red-400">{note}</p>
      )}
      <button
        type="submit"
        disabled={state === "loading"}
        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-6 py-3 text-sm font-semibold transition-colors"
      >
        {state === "loading" ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Send className="w-4 h-4 icon-flip" />
        )}
        إرسال الملاحظة
      </button>
    </form>
  );
}
