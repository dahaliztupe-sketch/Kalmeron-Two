"use client";

import { motion } from "motion/react";
import { AlertCircle, Sparkles, ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";

interface CreditExhaustedBannerProps {
  remainingBalance?: number;
  /**
   * رسالة الخادم كما هي. هي التي تحمل تاريخ التجدّد من المحفظة، وكانت الصفحة
   * ترميها وتظهر نصاً ثابتاً بدلاً منها.
   */
  serverMessage?: string;
  onRetry?: () => void;
}

export function CreditExhaustedBanner({
  remainingBalance,
  serverMessage,
  onRetry,
}: CreditExhaustedBannerProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] p-5 space-y-4"
      dir="rtl"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-rose-500/15 flex items-center justify-center shrink-0">
          <AlertCircle className="w-5 h-5 text-rose-400" />
        </div>
        <div className="flex-1 min-w-0">
          {/* كان النص يقول «حدّك اليومي»، والدلو اليومي أُزيل من مسار الخصم
              في 2026-12-07: رصيد واحد لكل رسالة من رصيد الخطة الشهري. نصٌّ
              يعد بحدّ يومي غير موجود يجعل المستخدم يظنّ أن غداً سيعود. */}
          <h3 className="font-bold text-white text-sm mb-1">انتهى رصيدك</h3>
          <p className="text-xs text-neutral-400 leading-relaxed">
            {serverMessage ??
              "كل رسالة تخصم رصيداً واحداً من رصيد خطتك، وقد نفد. ارفع خطتك أو اشترِ أرصدة إضافية للاستمرار."}
          </p>
          {typeof remainingBalance === "number" && (
            <p className="text-xs text-rose-300/70 mt-1">
              الرصيد المتبقي:{" "}
              <span className="font-bold text-rose-300">{remainingBalance}</span> نقطة
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <Link
          href="/pricing"
          className="inline-flex items-center gap-2 bg-gradient-to-l from-violet-600 to-fuchsia-600 hover:brightness-110 text-white text-sm font-bold px-4 py-2 rounded-xl transition-all"
        >
          <Sparkles className="w-4 h-4" />
          ترقية الخطة
          <ArrowLeft className="w-4 h-4" />
        </Link>
        {onRetry && (
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-2 text-sm text-neutral-400 hover:text-white border border-white/10 hover:border-white/20 px-4 py-2 rounded-xl transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            المحاولة مجدداً
          </button>
        )}
      </div>
    </motion.div>
  );
}
