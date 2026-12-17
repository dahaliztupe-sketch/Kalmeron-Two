"use client";

import { Loader2, X, Check, Users, RefreshCw, Clock } from "lucide-react";
import { cn } from "@/src/lib/utils";
import ReactMarkdown from "react-markdown";
import { motion } from "motion/react";
import { CreditExhaustedBanner } from "@/components/billing/CreditExhaustedBanner";
import { CouncilResponse } from "@/src/lib/chat/page-types";
import { COUNCIL_AGENTS, SLASH_COMMANDS, chipColorClasses } from "@/src/lib/chat/page-data";
import { COUNCIL_CLIENT_TIMEOUT_MS } from "@/src/lib/council/deadline";

export function CouncilPanel({
  question,
  onClose,
  responses,
  isLoading,
  creditExhausted,
  timedOut,
  onRetry,
}: {
  question: string;
  onClose: () => void;
  responses: CouncilResponse[];
  isLoading: boolean;
  creditExhausted?: boolean;
  timedOut?: boolean;
  onRetry?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="flex flex-col w-full max-w-md shrink-0 border-r border-white/10 bg-[#060a10] overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06] bg-black/20">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-indigo-400" />
          <span className="text-sm font-bold text-white">مجلس الخبراء</span>
          {isLoading && (
            <span className="flex gap-0.5">
              {[0, 150, 300].map((d) => (
                <span
                  key={d}
                  className="w-1 h-1 rounded-full bg-indigo-400 animate-bounce"
                  style={{ animationDelay: `${d}ms` }}
                />
              ))}
            </span>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-500 hover:text-white transition-all"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3 py-2 bg-indigo-500/5 border-b border-indigo-500/10">
        <p className="text-xs text-neutral-400 line-clamp-2">&quot;{question}&quot;</p>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin">
        {creditExhausted && (
          <CreditExhaustedBanner />
        )}
        {!creditExhausted && timedOut && (
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-amber-300">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>انتهت مهلة الاستجابة ({Math.round(COUNCIL_CLIENT_TIMEOUT_MS / 1000)} ثانية)</span>
            </div>
            {onRetry && (
              <button
                onClick={onRetry}
                className="flex items-center gap-1.5 text-xs text-white bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 px-3 py-1.5 rounded-lg transition-all shrink-0"
              >
                <RefreshCw className="w-3 h-3" /> أعد الإرسال
              </button>
            )}
          </div>
        )}
        {COUNCIL_AGENTS.map((agent) => {
          const resp = responses.find((r) => r.agentId === agent.agentName);
          const Icon = agent.icon;
          return (
            <div key={agent.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
              <div className={cn("flex items-center gap-2 px-3 py-2 border-b border-white/[0.04]", chipColorClasses(agent.color))}>
                <Icon className="w-3.5 h-3.5" />
                <span className="text-xs font-medium">{agent.label}</span>
                {resp?.streaming && (
                  <Loader2 className="w-3 h-3 animate-spin mr-auto" />
                )}
                {resp && !resp.streaming && (
                  <Check className="w-3 h-3 text-emerald-400 mr-auto" />
                )}
              </div>
              <div className="p-3 text-xs text-neutral-300 leading-relaxed min-h-[60px]">
                {resp?.content ? (
                  <div className="prose prose-xs prose-invert max-w-none" dir="auto">
                    <ReactMarkdown>{resp.content}</ReactMarkdown>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-neutral-600">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>في انتظار الرد...</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}

// ── ActiveAgentChip ────────────────────────────────────────────────────────

export function ActiveAgentChip({ agent, onClear }: {
  agent: typeof SLASH_COMMANDS[number];
  onClear: () => void;
}) {
  const Icon = agent.icon;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      className={cn(
        "flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border",
        chipColorClasses(agent.color)
      )}
    >
      <Icon className="w-3 h-3" />
      <span>{agent.label}</span>
      <button
        onClick={onClear}
        className="hover:opacity-70 transition-opacity ml-0.5"
        title="إلغاء الوكيل"
      >
        <X className="w-2.5 h-2.5" />
      </button>
    </motion.div>
  );
}

// ── MessageBubble ──────────────────────────────────────────────────────────
