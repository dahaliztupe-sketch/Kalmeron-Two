"use client";

import { useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Copy,
  Check,
  ThumbsUp,
  ThumbsDown,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import ReactMarkdown from "react-markdown";
import { AssistantContent } from "@/components/chat/AssistantContent";
import { motion, AnimatePresence } from "motion/react";
import { ThoughtChain, type Phase } from "@/components/chat/ThoughtChain";
import { FAILURE_TITLE, FAILURE_BODY, isFailureBubble, bubbleShowsActions, bubbleAttribution } from "@/src/lib/chat/failure";
import { Citation, ChatMessage } from "@/src/lib/chat/page-types";

export function CopyButton({ text }: { text: string }) {
  const t = useTranslations("Chat.actions");
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={handleCopy}
      className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-500 hover:text-neutral-200 transition-all opacity-0 group-hover:opacity-100"
      title={copied ? t("copied") : t("copy")}
    >
      {copied
        ? <Check className="w-3.5 h-3.5 text-emerald-400" />
        : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

// ── FeedbackButtons ────────────────────────────────────────────────────────

export function FeedbackButtons({ messageId, feedback, onFeedback }: {
  messageId: string;
  feedback?: "good" | "bad" | null;
  onFeedback: (id: string, val: "good" | "bad", comment?: string) => void;
}) {
  const [showComment, setShowComment] = useState(false);
  const [comment, setComment] = useState("");

  const handleBad = () => {
    if (feedback === "bad") return;
    setShowComment(true);
  };

  const submitBad = () => {
    onFeedback(messageId, "bad", comment.trim() || undefined);
    setShowComment(false);
    setComment("");
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={() => onFeedback(messageId, "good")}
          className={cn(
            "p-1.5 rounded-lg transition-all",
            feedback === "good"
              ? "text-emerald-400 bg-emerald-500/10"
              : "text-neutral-500 hover:text-emerald-400 hover:bg-emerald-500/10"
          )}
          title="إجابة جيدة"
        >
          <ThumbsUp className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleBad}
          className={cn(
            "p-1.5 rounded-lg transition-all",
            feedback === "bad"
              ? "text-rose-400 bg-rose-500/10"
              : "text-neutral-500 hover:text-rose-400 hover:bg-rose-500/10"
          )}
          title="إجابة سيئة"
        >
          <ThumbsDown className="w-3.5 h-3.5" />
        </button>
      </div>
      <AnimatePresence>
        {showComment && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-1 p-2.5 rounded-xl border border-rose-500/20 bg-rose-500/5 space-y-2">
              <p className="text-[10px] text-rose-300">ما الذي لم يعجبك؟ (اختياري)</p>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="معلومة غير دقيقة، إجابة غير مفيدة..."
                rows={2}
                className="w-full bg-transparent border border-white/10 rounded-lg p-2 text-xs text-neutral-300 placeholder-neutral-600 outline-none focus:border-rose-500/30 resize-none"
              />
              <div className="flex gap-1.5 justify-end">
                <button
                  onClick={() => { setShowComment(false); setComment(""); }}
                  className="text-[10px] text-neutral-500 hover:text-white px-2 py-1 rounded-lg hover:bg-white/10 transition-all"
                >
                  إلغاء
                </button>
                <button
                  onClick={submitBad}
                  className="text-[10px] text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 px-2 py-1 rounded-lg transition-all"
                >
                  إرسال
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── CitationCard ───────────────────────────────────────────────────────────

export function CitationCard({ citation }: { citation: Citation }) {
  const [expanded, setExpanded] = useState(false);
  const score = Math.round(citation.similarity * 100);
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="border border-white/[0.08] rounded-xl overflow-hidden bg-white/[0.02] hover:bg-white/[0.04] transition-colors"
    >
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-start gap-2.5 p-2.5 text-right"
      >
        <span className="shrink-0 w-5 h-5 rounded-md bg-cyan-500/15 border border-cyan-500/20 text-cyan-400 text-[10px] font-bold flex items-center justify-center">
          {citation.index}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-neutral-200 truncate">{citation.documentName}</p>
          <p className="text-[10px] text-neutral-500 mt-0.5">
            صفحة {citation.chunkIndex + 1} · دقة {score}%
          </p>
        </div>
        {expanded
          ? <ChevronUp className="w-3.5 h-3.5 text-neutral-600 shrink-0 mt-0.5" />
          : <ChevronDown className="w-3.5 h-3.5 text-neutral-600 shrink-0 mt-0.5" />}
      </button>
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: "auto" }}
            exit={{ height: 0 }}
            className="overflow-hidden"
          >
            <p className="px-2.5 pb-2.5 text-[11px] text-neutral-400 leading-relaxed border-t border-white/[0.05] pt-2">
              {citation.snippet}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── SlashCommandMenu ───────────────────────────────────────────────────────

export function MessageBubble({ m, isStreaming, activePhases, onFeedback, onRetry }: {
  m: ChatMessage;
  isStreaming: boolean;
  activePhases: Phase[];
  onFeedback?: (id: string, val: "good" | "bad", comment?: string) => void;
  onRetry?: () => void;
}) {
  const tChat = useTranslations("Chat");
  const isUser = m.role === "user";
  const [citationsOpen, setCitationsOpen] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "flex gap-3 w-full items-end group",
        isUser ? "justify-start flex-row" : "justify-end flex-row-reverse"
      )}
    >
      <Avatar className="h-8 w-8 shrink-0 border border-white/10 overflow-hidden">
        {isUser ? (
          <AvatarFallback className="bg-indigo-500/20 text-indigo-300 font-semibold text-sm">أ</AvatarFallback>
        ) : bubbleAttribution(m) === null ? (
          <AvatarFallback className="bg-rose-500/15 text-rose-300">
            <AlertCircle className="w-4 h-4" />
          </AvatarFallback>
        ) : (
          <div className="w-full h-full bg-[#070A18] flex items-center justify-center">
            <Image
              alt="Kalmeron AI"
              src="/brand/kalmeron-mark.svg"
              width={32}
              height={32}
              className="w-[78%] h-[78%] object-contain"
            />
          </div>
        )}
      </Avatar>

      <div className={cn(
        "rounded-2xl px-4 py-3.5 max-w-[85%] md:max-w-[75%] text-sm shadow-sm border relative",
        isUser
          ? "bg-indigo-500/10 border-indigo-500/20 text-white rounded-tr-sm"
          : isFailureBubble(m)
            ? "bg-rose-500/[0.04] border-rose-500/20 text-neutral-100 rounded-tl-sm"
            : "bg-white/[0.04] border-white/10 text-neutral-100 rounded-tl-sm"
      )}>
        {!isUser && (m.phases?.length || isStreaming) ? (
          <div className="mb-3 pb-3 border-b border-white/10">
            <ThoughtChain
              phases={isStreaming ? activePhases : m.phases}
              done={!isStreaming}
            />
          </div>
        ) : null}

        {/* Streaming or thinking indicator */}
        {(isStreaming || m.thinking) && !m.content && !isFailureBubble(m) && (
          <div className="flex flex-col gap-2 py-1">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:0ms]" />
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:150ms]" />
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:300ms]" />
            </div>
            {m.thinking && (
              <p className="text-[11px] text-indigo-300/60 animate-pulse">يفكّر المساعد…</p>
            )}
          </div>
        )}

        {/* فشل الدور: خطأ واحد في مكانه، بلا نسبة إلى وكيل وبلا أدوات تقييم */}
        {isFailureBubble(m) && (
          <div className="flex flex-col gap-2 py-0.5" dir="rtl">
            <p className="flex items-center gap-1.5 text-xs font-medium text-rose-300">
              <AlertCircle className="w-3.5 h-3.5" />
              {FAILURE_TITLE}
            </p>
            <p className="text-sm text-neutral-300 leading-relaxed">
              {m.failureDetail
                || (m.timedOut ? "انتهت مهلة الاستجابة قبل وصول الرد. جرّب مرة أخرى." : FAILURE_BODY)}
            </p>
            {m.content && (
              <div className="mt-1 pt-2 border-t border-rose-500/15">
                <p className="text-[10px] text-neutral-500 mb-1">ما وصل قبل الانقطاع</p>
                <div className="text-sm text-neutral-400 leading-relaxed" dir="auto">
                  <ReactMarkdown>{m.content}</ReactMarkdown>
                </div>
              </div>
            )}
            {onRetry && (
              <button
                onClick={onRetry}
                className="self-start flex items-center gap-1.5 text-xs text-indigo-300 hover:text-white border border-indigo-500/30 hover:border-indigo-400/50 px-3 py-1.5 rounded-xl transition-all bg-indigo-500/5 hover:bg-indigo-500/10"
              >
                <RefreshCw className="w-3 h-3" />
                أعد المحاولة
              </button>
            )}
          </div>
        )}

        {m.content && !isFailureBubble(m) && (
          isUser ? (
            <div className="prose prose-sm prose-invert max-w-none" dir="auto">
              <ReactMarkdown>{m.content}</ReactMarkdown>
            </div>
          ) : (
            <AssistantContent content={m.content} />
          )
        )}

        {m.role === "assistant" && m.citations && m.citations.length > 0 && (
          <div className="mt-3 pt-3 border-t border-white/10">
            <button
              onClick={() => setCitationsOpen((v) => !v)}
              className="flex items-center gap-2 text-[11px] text-cyan-400/80 hover:text-cyan-300 transition-colors mb-2"
            >
              <ExternalLink className="w-3 h-3" />
              <span className="uppercase tracking-wider">{tChat("sources")}</span>
              <span className="text-neutral-600">({m.citations.length})</span>
              {citationsOpen
                ? <ChevronUp className="w-3 h-3" />
                : <ChevronDown className="w-3 h-3" />}
            </button>
            <AnimatePresence>
              {citationsOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden space-y-1.5"
                >
                  {m.citations.map((c) => (
                    <CitationCard key={`${c.documentId}-${c.chunkIndex}`} citation={c} />
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {!isUser && !isStreaming && bubbleShowsActions(m) && (
          <div className="absolute -bottom-7 left-0 flex items-center gap-1">
            <CopyButton text={m.content} />
            {onFeedback && (
              <FeedbackButtons
                messageId={m.id}
                feedback={m.feedback}
                onFeedback={onFeedback}
              />
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ── ChatPageContent ────────────────────────────────────────────────────────
