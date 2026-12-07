"use client";

import React, {
  useState,
  useMemo,
} from "react";
import { useTranslations } from "next-intl";
import { X, Plus, MessageSquare, Trash2, Bookmark, Star, Search } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { motion, AnimatePresence } from "motion/react";
import { Conversation, SavedPrompt } from "@/src/lib/chat/page-types";

export function groupConversationsByDate(convs: Conversation[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfYesterday.getDate() - 1);
  const startOfWeek = new Date(startOfToday);
  startOfWeek.setDate(startOfWeek.getDate() - 7);

  const groups: { label: string; items: Conversation[] }[] = [
    { label: "اليوم", items: [] },
    { label: "أمس", items: [] },
    { label: "هذا الأسبوع", items: [] },
    { label: "أقدم", items: [] },
  ];

  for (const c of convs) {
    const d = c.updatedAt;
    if (d >= startOfToday) groups[0].items.push(c);
    else if (d >= startOfYesterday) groups[1].items.push(c);
    else if (d >= startOfWeek) groups[2].items.push(c);
    else groups[3].items.push(c);
  }
  return groups.filter((g) => g.items.length > 0);
}

export function SavedPromptsPanel({
  prompts, onSelect, onDelete, onClose,
}: {
  prompts: SavedPrompt[];
  onSelect: (text: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute bottom-full left-0 mb-2 w-80 bg-[#0d1120] border border-white/10 rounded-2xl shadow-2xl z-50 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-400" />
          <span className="text-sm font-semibold text-white">الأسئلة المحفوظة</span>
        </div>
        <button onClick={onClose} className="text-neutral-500 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-all">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="max-h-60 overflow-y-auto scrollbar-thin p-2">
        {prompts.length === 0 ? (
          <div className="text-center py-8 text-neutral-600 text-xs">
            <Bookmark className="w-6 h-6 mx-auto mb-2 opacity-50" />
            لا توجد أسئلة محفوظة بعد
          </div>
        ) : (
          prompts.map((p) => (
            <div
              key={p.id}
              className="flex items-start gap-2 p-2 hover:bg-white/5 rounded-xl group cursor-pointer transition-all"
              onClick={() => { onSelect(p.text); onClose(); }}
            >
              <p className="flex-1 text-xs text-neutral-300 line-clamp-2">{p.text}</p>
              <button
                onClick={(e) => { e.stopPropagation(); onDelete(p.id); }}
                className="shrink-0 p-1 opacity-0 group-hover:opacity-100 text-neutral-600 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-all"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── ChatSidebar ────────────────────────────────────────────────────────────

export function ChatSidebar({
  conversations, activeId, onSelect, onNew, onDelete, open,
}: {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations("Chat.sidebar");
  const [search, setSearch] = useState("");
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!search.trim()) return conversations;
    const q = search.toLowerCase();
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessage.toLowerCase().includes(q)
    );
  }, [conversations, search]);

  const groups = useMemo(() => groupConversationsByDate(filtered), [filtered]);

  const handleDeleteClick = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeleteConfirmId(id);
  };

  const confirmDelete = () => {
    if (deleteConfirmId) {
      onDelete(deleteConfirmId);
      setDeleteConfirmId(null);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 264, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.25, ease: "easeInOut" }}
          className="hidden md:flex flex-col border-l border-white/10 bg-[#080c14] overflow-hidden shrink-0"
        >
          <div className="p-3 space-y-2 border-b border-white/[0.06]">
            <button
              onClick={onNew}
              className="w-full flex items-center gap-2 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-all"
            >
              <Plus className="w-4 h-4 text-indigo-400" />
              {t("newConversation")}
            </button>
            <div className="relative">
              <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-600" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchPlaceholder")}
                className="w-full bg-white/[0.04] border border-white/[0.06] rounded-xl pr-8 pl-3 py-2 text-xs text-neutral-300 placeholder-neutral-600 outline-none focus:border-indigo-500/30 transition-colors"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 scrollbar-thin">
            {groups.length === 0 ? (
              <div className="text-center text-xs text-neutral-600 py-8">
                {search ? "لا نتائج" : t("noConversations")}
              </div>
            ) : (
              groups.map((group) => (
                <div key={group.label} className="mb-3">
                  <p className="text-[10px] uppercase tracking-wider text-neutral-600 px-2 py-1 mb-1">
                    {group.label}
                  </p>
                  {group.items.map((conv) => (
                    <div key={conv.id}>
                      {deleteConfirmId === conv.id ? (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.95 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="flex items-center gap-1.5 px-2 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 mb-0.5"
                          dir="rtl"
                        >
                          <span className="flex-1 text-[10px] text-rose-300 leading-tight">حذف هذه المحادثة؟</span>
                          <button
                            onClick={confirmDelete}
                            className="text-[10px] font-medium text-rose-400 hover:text-rose-300 bg-rose-500/20 hover:bg-rose-500/30 px-2 py-1 rounded-lg transition-all"
                          >
                            حذف
                          </button>
                          <button
                            onClick={() => setDeleteConfirmId(null)}
                            className="text-[10px] text-neutral-500 hover:text-white bg-white/5 hover:bg-white/10 px-2 py-1 rounded-lg transition-all"
                          >
                            إلغاء
                          </button>
                        </motion.div>
                      ) : (
                        <motion.button
                          whileTap={{ scale: 0.98 }}
                          onClick={() => onSelect(conv.id)}
                          className={cn(
                            "w-full text-right group flex items-start gap-2 px-3 py-2.5 rounded-xl transition-all mb-0.5",
                            activeId === conv.id
                              ? "bg-indigo-500/15 border border-indigo-500/20"
                              : "hover:bg-white/5 border border-transparent"
                          )}
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-neutral-500 mt-0.5 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-medium text-neutral-200 truncate">
                              {conv.title}
                            </div>
                            <div className="text-[10px] text-neutral-600 truncate mt-0.5">
                              {conv.lastMessage}
                            </div>
                          </div>
                          <button
                            onClick={(e) => handleDeleteClick(e, conv.id)}
                            title={t("deleteThread")}
                            className="shrink-0 p-1 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-red-500/20 hover:text-rose-400 text-neutral-600 transition-all"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </motion.button>
                      )}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>

          <div className="p-3 border-t border-white/[0.06]">
            <div className="text-[10px] text-neutral-600 text-center">{t("secureFooter")}</div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

// ── EmptyState ─────────────────────────────────────────────────────────────
