
import { ThoughtChain, type Phase } from "@/components/chat/ThoughtChain";

export type Citation = {
  index: number;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  snippet: string;
  similarity: number;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  phases?: Phase[];
  citations?: Citation[];
  timestamp?: Date;
  feedback?: "good" | "bad" | null;
  agentId?: string;
  thinking?: boolean;
  timedOut?: boolean;
  /** الدور فشل: لا إجابة وصلت، فالفقاعة تُعرض كخطأ واحد لا كرد. */
  failed?: boolean;
  /** سبب الفشل كما أبلغ عنه الخادم، إن أبلغ. */
  failureDetail?: string;
};

export type CouncilResponse = {
  agentId: string;
  label: string;
  content: string;
  streaming: boolean;
};

export type SavedPrompt = {
  id: string;
  text: string;
  savedAt: Date;
};

export type Conversation = {
  id: string;
  title: string;
  lastMessage: string;
  updatedAt: Date;
  messageCount: number;
};

// ── helpers ────────────────────────────────────────────────────────────────
