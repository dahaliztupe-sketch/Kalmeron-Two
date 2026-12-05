"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Cookie, X } from "lucide-react";

export function CookieBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (localStorage.getItem("cookieConsent")) return;
    const t = setTimeout(() => setShow(true), 600);
    return () => clearTimeout(t);
  }, []);

  // There is nothing optional to consent to: the only cookies this app sets are
  // the ones that keep you signed in. The old banner offered "accept all" against
  // "essential only" and stored the choice, but nothing ever read that value, so
  // both buttons did the same thing. It now just says so and remembers dismissal.
  const dismiss = () => {
    localStorage.setItem("cookieConsent", "acknowledged");
    setShow(false);
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: "spring", stiffness: 280, damping: 28 }}
          className="fixed bottom-2 left-2 right-2 md:bottom-4 md:left-auto md:right-6 md:max-w-md z-[9999]"
          dir="rtl"
          role="dialog"
          aria-label="إشعار الكوكيز"
        >
          <div className="rounded-2xl border border-white/[0.10] bg-[#0C0F1A]/95 backdrop-blur-xl shadow-[0_20px_60px_-10px_rgba(0,0,0,0.8)] p-3 md:p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Cookie className="h-4 w-4 text-brand-cyan shrink-0" />
                <span className="text-sm font-bold text-white">نستخدم ملفات الكوكيز</span>
              </div>
              <button
                onClick={dismiss}
                aria-label="إغلاق"
                className="text-neutral-400 hover:text-white transition-colors mt-0.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-neutral-400 leading-relaxed mb-3 md:mb-4">
              نستخدم ملفات كوكيز ضرورية فقط: ملف الجلسة الذي يبقيك مسجّل الدخول. لا توجد كوكيز
              تحليلات أو إعلانات في المتصفح، لذلك لا شيء تختار السماح به أو منعه. أحداث الاستخدام
              تُسجَّل على الخادم دون بيانات شخصية. التفاصيل في{" "}
              <Link href="/privacy" className="text-brand-cyan underline hover:text-white transition-colors">
                سياسة الخصوصية
              </Link>
              .
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={dismiss}
                className="flex-1 rounded-xl bg-brand-cyan text-black text-sm font-bold py-2 hover:bg-cyan-300 transition-colors"
              >
                حسنًا
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
