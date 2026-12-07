"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { EMPTY_STATE_KEYS } from "@/src/lib/chat/page-data";

export function EmptyState({ onSuggestion }: { onSuggestion: (s: string) => void }) {
  const t = useTranslations("Chat.emptyState");
  const tSuggRaw = useTranslations("Chat.emptyState.suggestions");
  const tSugg = tSuggRaw as unknown as (k: string) => string;
  return (
    <div className="flex flex-col items-center justify-center h-full py-8 text-center px-4" dir="rtl">
      <motion.div
        initial={{ opacity: 0, scale: 0.8, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "circOut" }}
        className="relative mb-6"
      >
        <div className="absolute inset-0 rounded-3xl bg-gradient-to-br from-cyan-500/30 via-indigo-500/30 to-fuchsia-500/30 blur-2xl logo-halo" />
        <div className="relative w-20 h-20 rounded-3xl border border-white/10 bg-[#070A18]/80 backdrop-blur-md flex items-center justify-center shadow-xl overflow-hidden">
          <Image
            alt="Kalmeron AI"
            src="/brand/kalmeron-mark.svg"
            width={64}
            height={64}
            className="w-[78%] h-[78%] object-contain"
          />
        </div>
        <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-emerald-400 flex items-center justify-center border-2 border-[#080c14]">
          <span className="w-2 h-2 rounded-full bg-white animate-ping" />
        </div>
      </motion.div>

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
        <h3 className="text-xl md:text-2xl font-bold text-white mb-2">{t("greeting")}</h3>
        <p className="text-neutral-400 text-sm leading-relaxed max-w-md mb-6">
          {t("description")}
        </p>
        <p className="text-[11px] text-neutral-600 mb-6">
          اكتب <span className="text-indigo-400 font-mono">/cfo</span> أو{" "}
          <span className="text-violet-400 font-mono">/legal</span> أو{" "}
          <span className="text-rose-400 font-mono">/marketing</span> لتوجيه سؤالك لوكيل متخصص
        </p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25 }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-2xl"
      >
        {EMPTY_STATE_KEYS.map((key, i) => {
          const text = tSugg(key);
          return (
            <motion.button
              key={key}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.05 }}
              onClick={() => onSuggestion(text)}
              className="text-right text-sm bg-white/[0.04] border border-white/10 hover:bg-white/[0.08] hover:border-indigo-400/30 text-neutral-200 px-4 py-3 rounded-xl transition-all text-start leading-relaxed"
            >
              {text}
            </motion.button>
          );
        })}
      </motion.div>
    </div>
  );
}

// ── CouncilPanel ───────────────────────────────────────────────────────────
