"use client";

import { useState, useEffect, useMemo } from "react";
import { query } from "firebase/firestore";
import { ChevronRight, Zap } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { motion } from "motion/react";
import { SLASH_COMMANDS, chipColorClasses } from "@/src/lib/chat/page-data";

export function SlashCommandMenu({ query, onSelect, onClose }: {
  query: string;
  onSelect: (cmd: typeof SLASH_COMMANDS[number]) => void;
  onClose: () => void;
}) {
  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return SLASH_COMMANDS.filter((c) =>
      c.cmd.includes(q) ||
      c.label.includes(q) ||
      c.description.includes(q) ||
      (c.aliases?.some((a) => a.includes(q)) ?? false)
    ).slice(0, 6);
  }, [query]);

  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    async function reset() { setActiveIdx(0); }
    void reset();
  }, [query]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, filtered.length - 1)); }
      if (e.key === "ArrowUp")   { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)); }
      if (e.key === "Enter")     { e.preventDefault(); if (filtered[activeIdx]) onSelect(filtered[activeIdx]); }
      if (e.key === "Escape")    onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [filtered, activeIdx, onSelect, onClose]);

  if (filtered.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="absolute bottom-full left-0 right-0 mb-2 bg-[#0d1120] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50"
    >
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center gap-2">
        <Zap className="w-3.5 h-3.5 text-indigo-400" />
        <span className="text-[11px] text-neutral-400">أوامر الوكلاء السريعة</span>
        <span className="mr-auto text-[10px] text-neutral-600">↑↓ تنقل · Enter اختيار · Esc إغلاق</span>
      </div>
      {filtered.map((cmd, i) => {
        const Icon = cmd.icon;
        return (
          <button
            key={cmd.cmd}
            onClick={() => onSelect(cmd)}
            onMouseEnter={() => setActiveIdx(i)}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2.5 text-right transition-colors",
              i === activeIdx ? "bg-white/[0.06]" : "hover:bg-white/[0.04]"
            )}
          >
            <div className={cn("w-7 h-7 rounded-lg flex items-center justify-center shrink-0", chipColorClasses(cmd.color))}>
              <Icon className="w-3.5 h-3.5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-white">{cmd.label}</span>
                <span className="text-[10px] text-neutral-500 font-mono">{cmd.cmd}</span>
              </div>
              <p className="text-[11px] text-neutral-500 truncate">{cmd.description}</p>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
          </button>
        );
      })}
    </motion.div>
  );
}

// ── SavedPromptsPanel ──────────────────────────────────────────────────────
