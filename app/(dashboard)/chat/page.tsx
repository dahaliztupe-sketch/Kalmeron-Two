"use client";

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  Suspense,
} from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/src/lib/firebase";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  collection,
  getDocs,
  query,
  orderBy,
  limit,
  deleteDoc,
} from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import {
  Loader2,
  Send,
  Paperclip,
  X,
  Square,
  FileText,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  Download,
  Bookmark,
  BookmarkCheck,
  Star,
  Users,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { parseSseBlocks, isTerminalEvent, streamOutcome, isNonSseResponse } from "@/src/lib/chat/stream-outcome";
import { toast } from "sonner";
import { motion, AnimatePresence } from "motion/react";
import { ThoughtChain, type Phase } from "@/components/chat/ThoughtChain";
import { VoiceInputButton } from "@/components/chat/VoiceInputButton";
import { ChatSkeleton } from "@/components/ui/PageSkeleton";
import { CreditExhaustedBanner } from "@/components/billing/CreditExhaustedBanner";
import { TurnCounter } from "@/components/billing/TurnCounter";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { reportClientError } from "@/src/lib/report-client-error";
import { FAILURE_BODY, isFailureBubble } from "@/src/lib/chat/failure";

import { Citation, ChatMessage, Conversation, CouncilResponse, SavedPrompt } from "@/src/lib/chat/page-types";
import { COUNCIL_AGENTS, SLASH_COMMANDS, chipColorClasses, getDailyPrompts } from "@/src/lib/chat/page-data";
import { COUNCIL_CLIENT_TIMEOUT_MS } from "@/src/lib/council/deadline";
import { ChatSidebar, SavedPromptsPanel } from "@/components/chat/ChatSidebar";
import { MessageBubble } from "@/components/chat/MessageParts";
import { SlashCommandMenu } from "@/components/chat/ComposerParts";
import { EmptyState } from "@/components/chat/ChatEmptyState";
import { CouncilPanel, ActiveAgentChip } from "@/components/chat/CouncilPanel";

function ChatPageContent() {
  const tChat = useTranslations("Chat");
  const tToasts = useTranslations("Chat.toasts");
  const tInput = useTranslations("Chat.input");
  const tCommon = useTranslations("Common");
  const tDash = useTranslations("Dashboard");

  const searchParams = useSearchParams();
  const { user } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [activePhases, setActivePhases] = useState<Phase[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [pdfContext, setPdfContext] = useState<string | null>(null);
  const [pdfFilename, setPdfFilename] = useState<string>("");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>("default-chat");
  const [savedPrompts, setSavedPrompts] = useState<SavedPrompt[]>([]);
  const [showSavedPrompts, setShowSavedPrompts] = useState(false);
  const [userStage, setUserStage] = useState<string>("default");
  const [chatWaiting, setChatWaiting] = useState<string | null>(null);
  const [chatCreditExhausted, setChatCreditExhausted] = useState(false);
  const [chatCreditBalance, setChatCreditBalance] = useState<number | undefined>(undefined);
  const [chatRefusalMessage, setChatRefusalMessage] = useState<string | undefined>(undefined);
/** Silence allowed mid-answer before the client gives up. Sits above the
 * route's own 50s deadline so the server's clean error wins the race. */
const CHAT_IDLE_TIMEOUT_MS = 55_000;

  const chatTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const councilAbortRef = useRef<AbortController | null>(null);
  const isTimeoutAbortRef = useRef(false);

  // Slash command state
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [activeAgent, setActiveAgent] = useState<typeof SLASH_COMMANDS[number] | null>(null);

  // Council mode state
  const [councilOpen, setCouncilOpen] = useState(false);
  const [councilQuestion, setCouncilQuestion] = useState("");
  const [councilResponses, setCouncilResponses] = useState<CouncilResponse[]>([]);
  const [councilLoading, setCouncilLoading] = useState(false);
  const [councilCreditExhausted, setCouncilCreditExhausted] = useState(false);
  const [councilTimedOut, setCouncilTimedOut] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  // The id of the turn in flight, so a stop can be declared in its own request.
  const turnIdRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // ── Fetch user profile stage ─────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, "users", user.uid))
      .then((snap) => {
        if (snap.exists()) {
          const stage = snap.data()?.stage;
          if (stage && typeof stage === "string") setUserStage(stage);
        }
      })
      .catch(() => {});
  }, [user]);

  // ── Mobile: visualViewport keyboard avoidance ─────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    const vv = window.visualViewport;
    if (!vv) return;
    const handler = () => {
      const offset = Math.max(0, window.innerHeight - vv.height - (vv.offsetTop || 0));
      document.documentElement.style.setProperty("--keyboard-offset", `${offset}px`);
    };
    vv.addEventListener("resize", handler);
    vv.addEventListener("scroll", handler);
    return () => {
      vv.removeEventListener("resize", handler);
      vv.removeEventListener("scroll", handler);
      document.documentElement.style.removeProperty("--keyboard-offset");
    };
  }, []);

  // ── Conversation management ──────────────────────────────────────────────
  const loadConversations = useCallback(async () => {
    if (!user) return;
    try {
      const convRef = collection(db, "users", user.uid, "chat_history");
      const snapshot = await getDocs(
        query(convRef, orderBy("updated_at", "desc"), limit(30))
      );
      const convs: Conversation[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const msgs: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        const lastMsg = msgs[msgs.length - 1];
        convs.push({
          id: docSnap.id,
          title: data.title || (msgs[0]?.content?.slice(0, 40) || tDash("newConversation")),
          lastMessage: lastMsg?.content?.slice(0, 60) || "",
          updatedAt: data.updated_at?.toDate?.() || new Date(),
          messageCount: msgs.length,
        });
      });
      setConversations(convs);
    } catch {}
  }, [user, tDash]);

  const loadChat = useCallback(async (convId: string) => {
    if (!user) return;
    try {
      const chatRef = doc(db, "users", user.uid, "chat_history", convId);
      const chatSnap = await getDoc(chatRef);
      if (chatSnap.exists()) {
        const data = chatSnap.data();
        if (Array.isArray(data.messages)) setMessages(data.messages as ChatMessage[]);
        else setMessages([]);
      } else {
        setMessages([]);
      }
    } catch { setMessages([]); }
  }, [user]);

  useEffect(() => {
    async function run() { await loadConversations(); }
    void run();
  }, [user, loadConversations]);
  useEffect(() => {
    async function run() { if (activeConvId) await loadChat(activeConvId); }
    void run();
  }, [activeConvId, loadChat]);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollIntoView({ behavior: "smooth" });
  }, [messages, activePhases]);

  const autoResize = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 160) + "px";
    }
  };

  const saveChatToFirestore = useCallback(async (updatedMessages: ChatMessage[]) => {
    if (!user) return;
    const chatRef = doc(db, "users", user.uid, "chat_history", activeConvId);
    const chatSnap = await getDoc(chatRef);
    const firstUserMsg = updatedMessages.find((m) => m.role === "user");
    const title = firstUserMsg?.content?.slice(0, 40) || tDash("newConversation");
    const payload = {
      userId: user.uid,
      title,
      messages: updatedMessages.map((m) => ({
        id: m.id, role: m.role, content: m.content,
        phases: m.phases || [], citations: m.citations || [],
        feedback: m.feedback || null,
        createdAt: new Date(),
      })),
      updated_at: serverTimestamp(),
    };
    if (chatSnap.exists()) await updateDoc(chatRef, payload);
    else await setDoc(chatRef, { ...payload, created_at: serverTimestamp() });
    loadConversations();
  }, [user, activeConvId, loadConversations, tDash]);

  // ── Send message ─────────────────────────────────────────────────────────
  const sendMessage = async (content: string) => {
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content,
      timestamp: new Date(),
    };
    const assistantId = `a-${Date.now()}`;
    const baseMessages = [...messages, userMsg];
    setMessages([
      ...baseMessages,
      { id: assistantId, role: "assistant", content: "", phases: [] },
    ]);
    setIsLoading(true);
    setActivePhases([]);
    setChatCreditExhausted(false);
    isTimeoutAbortRef.current = false;

    const controller = new AbortController();
    abortRef.current = controller;

    // 3s thinking indicator inside assistant bubble → 5s outer wait text → 15s updated text.
    for (const t of chatTimersRef.current) clearTimeout(t);
    chatTimersRef.current = [];
    chatTimersRef.current.push(
      setTimeout(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && m.content === "" ? { ...m, thinking: true } : m
          )
        );
      }, 3000),
      setTimeout(() => setChatWaiting("المساعد يعمل على ردّك، يرجى الانتظار…"), 5000),
      setTimeout(() => setChatWaiting("يستغرق الأمر وقتاً أطول من المعتاد، يرجى الصبر…"), 15000),
    );

    // The abort is a *silence* timeout, not a stopwatch from send.
    //
    // It used to be a flat 30s from the moment the request left, which killed
    // answers that were streaming fine and — because the route charges before
    // the model runs — kept the charge for a reply the user never saw. The
    // route now holds a 50s deadline of its own and refunds on failure, so the
    // client only needs to give up when nothing at all arrives for a while.
    // Every server event re-arms it.
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const armIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        isTimeoutAbortRef.current = true;
        controller.abort();
      }, CHAT_IDLE_TIMEOUT_MS);
    };

    try {
      const token = user ? await user.getIdToken().catch(() => null) : null;
      // Sent as X-Request-ID so the client knows the id of this turn: the stop
      // has to be declared in a request of its own, because the chat request is
      // torn down on disconnect and cannot settle its own charge.
      const turnId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `turn-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      turnIdRef.current = turnId;
      const res = await fetch("/api/chat", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Request-ID": turnId,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          // The same id as the header: the stop sends it back to /api/chat/abort,
          // and the record has to be written under it for the refund to fire.
          requestId: turnId,
          messages: baseMessages.map((m) => ({ role: m.role, content: m.content })),
          isGuest: !user,
          threadId: user?.uid ? `thread-${user.uid}` : undefined,
          uiContext: activeAgent
            ? { agentHint: activeAgent.cmd, agentName: activeAgent.agentName }
            : {},
        }),
      });

      // Detect 402 (credit exhaustion) before reading the stream
      if (res.status === 402) {
        let remainingBalance: number | undefined;
        let refusalMessage: string | undefined;
        try {
          const errData = await res.clone().json();
          remainingBalance = errData.remainingBalance ?? errData.balance;
          // رسالة الخادم تحمل تاريخ التجدّد من المحفظة؛ كانت تُرمى هنا ويُعرض
          // نصّ ثابت بدلاً منها. انظر components/billing/CreditExhaustedBanner.
          refusalMessage = typeof errData.message === "string" ? errData.message : undefined;
        } catch {}
        setChatCreditBalance(remainingBalance);
        setChatRefusalMessage(refusalMessage);
        setChatCreditExhausted(true);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return;
      }
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      // السقف الشهري ليس خطأ: الرسالة العربية تُعرض في فقاعة الرد كما هي،
      // بلا رصاصة خطأ حمراء ولا شاشة تعطّل.
      if (res.headers.get("content-type")?.includes("application/json")) {
        const capped = await res.clone().json().catch(() => null);
        if (
          (capped?.code === "turn_budget_exhausted" || capped?.code === "daily_cap") &&
          typeof capped.message === "string"
        ) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: capped.message, thinking: false } : m
            )
          );
          return;
        }
      }

      // A 200 that is not an SSE stream (an error object, a proxy page, an
      // empty body) used to be read as a stream that never ended: the bubble
      // spun forever on credits already spent. Say what came back instead.
      if (isNonSseResponse(res.headers.get("content-type"))) {
        let message = tToasts("genericError");
        try {
          const body = await res.clone().json();
          message = body?.message || body?.error || message;
        } catch {
          /* not JSON either */
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: message, thinking: false } : m
          )
        );
        toast.error(message);
        return;
      }

      // Headers mean the stream is open; from here the timer measures silence.
      armIdleTimer();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let collectedText = "";
      let collectedPhases: Phase[] = [];
      let collectedCitations: Citation[] = [];
      // A turn is over only when the server says so. Tracked so the loop can
      // tell "finished" from "the stream just stopped".
      let sawTerminal = false;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const handleEvent = (event: string, data: any) => {
        // Any event is proof the server is still working on this answer.
        armIdleTimer();
        if (isTerminalEvent(event)) sawTerminal = true;
        if (event === "phase") {
          collectedPhases = [...collectedPhases, { id: data.id, label: data.label }];
          setActivePhases(collectedPhases);
        } else if (event === "delta") {
          collectedText += data.text || "";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: collectedText, phases: collectedPhases }
                : m
            )
          );
        } else if (event === "citations") {
          collectedCitations = Array.isArray(data?.items) ? data.items : [];
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, citations: collectedCitations } : m
            )
          );
        } else if (event === "done") {
          setMessages((prev) => {
            const next = prev.map((m) =>
              m.id === assistantId
                ? {
                  ...m,
                  content: collectedText,
                  phases: collectedPhases,
                  citations: collectedCitations,
                  agentId: activeAgent?.cmd,
                }
                : m
            );
            void saveChatToFirestore(next);
            return next;
          });
        } else if (event === "error") {
          // The server failed the turn (and refunded it). End the thinking
          // state here: the toast disappears, the bubble must not.
          const message = data.message || tToasts("genericError");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                  ...m,
                  content: collectedText,
                  failureDetail: message,
                  thinking: false,
                  failed: true,
                }
                : m
            )
          );
          // لا توست هنا: الخطأ يظهر مرة واحدة، في مكانه داخل المحادثة.
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSseBlocks(buffer);
        buffer = parsed.rest;
        for (const ev of parsed.events) {
          try { handleEvent(ev.event, JSON.parse(ev.data)); } catch {}
        }
      }

      // The stream closed. If it never reached a terminal event the answer is
      // gone, so the bubble has to stop looking like one is still coming.
      if (streamOutcome(sawTerminal) === "incomplete") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                ...m,
                content: collectedText,
                failureDetail: FAILURE_BODY,
                thinking: false,
                failed: true,
              }
            : m
          )
        );
      }
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      if (isAbort && isTimeoutAbortRef.current) {
        // Timeout-triggered abort: show Arabic error + retry flag inside the bubble
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: "", thinking: false, timedOut: true }
              : m
          )
        );
      } else if (!isAbort) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: FAILURE_BODY, thinking: false, failed: true }
              : m
          )
        );
      }
      // User-initiated abort (stop button): silently discard the placeholder
      if (isAbort && !isTimeoutAbortRef.current) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      }
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      for (const t of chatTimersRef.current) clearTimeout(t);
      chatTimersRef.current = [];
      setChatWaiting(null);
      setIsLoading(false);
      setActivePhases([]);
      abortRef.current = null;
      isTimeoutAbortRef.current = false;
    }
  };

  // ── Council mode (SSE per-agent streaming) ───────────────────────────────
  const openCouncil = async (overrideQuestion?: string) => {
    const question = overrideQuestion || input.trim() || (messages.length > 0 ? messages[messages.length - 1].content : "");
    if (!question) { toast.error("اكتب سؤالك أولاً ثم اسأل المجلس"); return; }
    setCouncilQuestion(question);
    setCouncilOpen(true);
    setCouncilLoading(true);
    // Use agentName (registry key) as agentId so it matches the SSE stream events
    setCouncilResponses(
      COUNCIL_AGENTS.map((a) => ({ agentId: a.agentName, label: a.label, content: "", streaming: true }))
    );

    const token = user ? await user.getIdToken().catch(() => null) : null;

    // The browser's own ceiling on a council stream. It has to sit above the
    // server's 45-second call budget: at 30 seconds the tab was aborting
    // councils that were still working, over a charge already taken. The number
    // lives in src/lib/council/deadline.ts with the other three.
    const councilController = new AbortController();
    councilAbortRef.current = councilController;
    const councilWaitTimer = setTimeout(() => {
      setCouncilResponses((prev) =>
        prev.map((r) => r.streaming && r.content === ""
          ? { ...r, content: "يعمل المجلس على إعداد إجابته، يرجى الانتظار…" }
          : r
        )
      );
    }, 5000);
    const councilTimeout = setTimeout(() => {
      councilController.abort();
      setCouncilTimedOut(true);
      const seconds = Math.round(COUNCIL_CLIENT_TIMEOUT_MS / 1000);
      setCouncilResponses((prev) =>
        prev.map((r) => r.streaming ? { ...r, content: `انتهت مهلة الاستجابة (${seconds} ثانية)`, streaming: false } : r)
      );
    }, COUNCIL_CLIENT_TIMEOUT_MS);

    try {
      const res = await fetch("/api/council/stream", {
        method: "POST",
        signal: councilController.signal,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          question,
          agentIds: COUNCIL_AGENTS.map((a) => a.agentName),
          mode: "fast",
        }),
      });

      if (res.status === 402) {
        setCouncilCreditExhausted(true);
        setCouncilResponses((prev) =>
          prev.map((r) => ({ ...r, streaming: false }))
        );
        setCouncilLoading(false);
        return;
      }
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      // Parse SSE events from the stream
      const parseEvents = (chunk: string) => {
        buffer += chunk;
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          const eventLine = part.split("\n").find((l) => l.startsWith("event: "));
          const dataLine = part.split("\n").find((l) => l.startsWith("data: "));
          if (!eventLine || !dataLine) continue;
          const event = eventLine.slice(7).trim();
          let data: Record<string, unknown> = {};
          try { data = JSON.parse(dataLine.slice(5)); } catch { continue; }

          if (event === "agent_done") {
            const { agentId, markdown, error } = data as {
              agentId: string; markdown?: string; error?: string;
            };
            setCouncilResponses((prev) =>
              prev.map((r) =>
                r.agentId === agentId
                  ? {
                      ...r,
                      content: markdown || (error ? `تعذّر الحصول على رأي هذا الوكيل` : "لا يوجد رد"),
                      streaming: false,
                    }
                  : r
              )
            );
          }
        }
      };

      // Read the SSE stream
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parseEvents(decoder.decode(value, { stream: true }));
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      if (!isAbort) {
        setCouncilResponses((prev) =>
          prev.map((r) => r.streaming ? { ...r, content: "تعذّر الحصول على رأي هذا الوكيل", streaming: false } : r)
        );
      }
    } finally {
      clearTimeout(councilWaitTimer);
      clearTimeout(councilTimeout);
      councilAbortRef.current = null;
    }

    setCouncilLoading(false);
  };

  // ── File upload ──────────────────────────────────────────────────────────
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf") { toast.error(tToasts("fileError")); return; }
    if (!user) { toast.error(tChat("toasts.genericError")); return; }
    setIsUploading(true);
    setPdfFilename(file.name);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/extract-pdf", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        body: formData,
      });
      const data = await res.json();
      if (data.text) { setPdfContext(data.text); toast.success(tToasts("fileExtracted")); }
      else throw new Error(data.error);
    } catch { toast.error(tToasts("fileError")); setPdfFilename(""); }
    finally { setIsUploading(false); if (fileInputRef.current) fileInputRef.current.value = ""; }
  };

  const stopGenerating = useCallback(() => {
    const turnId = turnIdRef.current;
    turnIdRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    // Declare the stop in its own request. The chat request is torn down when
    // this aborts, so the server cannot see the stop from inside it; the refund
    // is decided by /api/chat/abort reading the record written at charge time.
    if (turnId && user) {
      void user
        .getIdToken()
        .then((t) =>
          fetch("/api/chat/abort", {
            method: "POST",
            keepalive: true,
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
            body: JSON.stringify({ requestId: turnId }),
          }),
        )
        .catch(() => {});
    }
    setIsLoading(false);
    setActivePhases([]);
    setMessages((prev) => { void saveChatToFirestore(prev); return prev; });
  }, [saveChatToFirestore, user]);

  const exportConversation = useCallback(() => {
    if (messages.length === 0) { toast.error("لا توجد رسائل للتصدير"); return; }
    const lines = [
      `# محادثة كلميرون`,
      `**التاريخ:** ${new Date().toLocaleDateString("ar-EG")}`,
      "", "---", "",
    ];
    for (const m of messages) {
      const role = m.role === "user" ? "**أنت:**" : "**كلميرون:**";
      lines.push(`${role}\n\n${m.content}`);
      lines.push("\n---\n");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `kalmeron-chat-${Date.now()}.md`; a.click();
    URL.revokeObjectURL(url);
    toast.success("تم تصدير المحادثة");
  }, [messages]);

  const startNewConversation = () => {
    const newId = `chat-${Date.now()}`;
    setActiveConvId(newId);
    setMessages([]);
    setActiveAgent(null);
  };

  const deleteConversation = async (id: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, "users", user.uid, "chat_history", id));
      loadConversations();
      if (activeConvId === id) startNewConversation();
    } catch { toast.error(tToasts("genericError")); }
  };

  const loadSavedPrompts = useCallback(async () => {
    if (!user) return;
    try {
      const ref = collection(db, "users", user.uid, "saved_prompts");
      const snap = await getDocs(query(ref, orderBy("savedAt", "desc"), limit(30)));
      const items: SavedPrompt[] = [];
      snap.forEach((d) => {
        const data = d.data();
        items.push({ id: d.id, text: data.text, savedAt: data.savedAt?.toDate?.() || new Date() });
      });
      setSavedPrompts(items);
    } catch {}
  }, [user]);

  useEffect(() => {
    async function run() { await loadSavedPrompts(); }
    void run();
  }, [loadSavedPrompts]);

  const saveCurrentPrompt = async () => {
    if (!user || !input.trim()) return;
    const id = `sp-${Date.now()}`;
    const ref = doc(db, "users", user.uid, "saved_prompts", id);
    await setDoc(ref, { text: input.trim(), savedAt: serverTimestamp() }).catch(() => {});
    setSavedPrompts((prev) => [{ id, text: input.trim(), savedAt: new Date() }, ...prev]);
    toast.success("تم حفظ السؤال");
  };

  const deleteSavedPrompt = async (id: string) => {
    if (!user) return;
    await deleteDoc(doc(db, "users", user.uid, "saved_prompts", id)).catch(() => {});
    setSavedPrompts((prev) => prev.filter((p) => p.id !== id));
  };

  const onFeedback = useCallback(async (messageId: string, val: "good" | "bad", comment?: string) => {
    setMessages((prev) => prev.map((m) => m.id === messageId ? { ...m, feedback: val } : m));
    if (!user) return;
    try {
      const chatRef = doc(db, "users", user.uid, "chat_history", activeConvId);
      const snap = await getDoc(chatRef);
      if (snap.exists()) {
        const msgs: ChatMessage[] = (snap.data().messages || []) as ChatMessage[];
        const updated = msgs.map((m: ChatMessage) =>
          m.id === messageId ? { ...m, feedback: val } : m
        );
        await updateDoc(chatRef, { messages: updated });
      }
      // Store in dedicated feedbacks collection with optional comment
      const fbRef = doc(db, "feedbacks", `${user.uid}_${messageId}`);
      await setDoc(fbRef, {
        userId: user.uid,
        messageId,
        conversationId: activeConvId,
        rating: val,
        comment: comment || null,
        timestamp: serverTimestamp(),
        agentId: messages.find((m) => m.id === messageId)?.agentId || null,
      });
    } catch (error) {
      // This used to swallow the failure and still show the thank-you toast, so
      // a rejected write looked like a saved rating. Report it; the toast stays
      // because the rating is already applied optimistically in the UI.
      reportClientError(error, "chat:onFeedback", {
        code: (error as { code?: string })?.code,
      });
    }
    toast.success(
      val === "good" ? "شكراً! سيساعدنا ذلك في التحسين" : "شكراً على ملاحظتك، سنعمل على التحسين"
    );
  }, [user, activeConvId, messages]);

  // ── Input handling ───────────────────────────────────────────────────────
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInput(val);
    autoResize();

    // Slash command detection
    const lastWord = val.split(/\s/)[0] || "";
    if (lastWord.startsWith("/") && lastWord.length >= 1) {
      setSlashQuery(lastWord);
    } else {
      setSlashQuery(null);
    }
  };

  const applySlashCommand = useCallback((cmd: typeof SLASH_COMMANDS[number]) => {
    setActiveAgent(cmd);
    setInput(cmd.prompt);
    setSlashQuery(null);
    textareaRef.current?.focus();
    // Move cursor to end
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.selectionStart = textareaRef.current.value.length;
        textareaRef.current.selectionEnd = textareaRef.current.value.length;
      }
    }, 0);
  }, []);

  const onFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading) return;
    if (!input.trim() && !pdfContext) return;
    const messageContent = pdfContext
      ? `[PDF: ${pdfFilename || "document"}]\n${pdfContext}\n\n${input}`
      : input;
    void sendMessage(messageContent);
    setInput("");
    setPdfContext(null);
    setPdfFilename("");
    setSlashQuery(null);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // If slash menu is open, let it handle arrow/enter
    if (slashQuery !== null && ["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (isLoading) return;
      if (!input.trim() && !pdfContext) return;
      const messageContent = pdfContext
        ? `[PDF: ${pdfFilename || "document"}]\n${pdfContext}\n\n${input}`
        : input;
      void sendMessage(messageContent);
      setInput("");
      setPdfContext(null);
      setPdfFilename("");
      setSlashQuery(null);
      if (textareaRef.current) textareaRef.current.style.height = "auto";
    }
  };

  // Auto-send from URL ?q=
  const autoSentRef = useRef(false);
  const sendMessageRef = useRef(sendMessage);
  useEffect(() => { sendMessageRef.current = sendMessage; });
  useEffect(() => {
    if (!user || autoSentRef.current) return;
    const initialQ = searchParams.get("q");
    if (!initialQ) return;
    autoSentRef.current = true;
    const t = setTimeout(() => { void sendMessageRef.current(initialQ); }, 300);
    return () => clearTimeout(t);
  }, [user, searchParams]);

  // Load a specific conversation from URL ?conv=<id> (deep-links from dashboard)
  const convLoadedRef = useRef(false);
  useEffect(() => {
    if (!user || convLoadedRef.current) return;
    const convId = searchParams.get("conv");
    if (!convId) return;
    convLoadedRef.current = true;
    void (async () => {
      setActiveConvId(convId);
      await loadChat(convId);
    })();
  }, [user, searchParams, loadChat]);

  return (
    <AppShell>
      <div className="flex h-[calc(100vh-64px)] overflow-hidden" dir="rtl">
        <ChatSidebar
          conversations={conversations}
          activeId={activeConvId}
          onSelect={(id) => { setActiveConvId(id); }}
          onNew={startNewConversation}
          onDelete={deleteConversation}
          open={sidebarOpen}
          onToggle={() => setSidebarOpen(!sidebarOpen)}
        />

        {/* Council Panel */}
        <AnimatePresence>
          {councilOpen && (
            <CouncilPanel
              question={councilQuestion}
              onClose={() => {
                setCouncilOpen(false);
                setCouncilResponses([]);
                setCouncilCreditExhausted(false);
                setCouncilTimedOut(false);
              }}
              responses={councilResponses}
              isLoading={councilLoading}
              creditExhausted={councilCreditExhausted}
              timedOut={councilTimedOut}
              onRetry={() => {
                setCouncilTimedOut(false);
                setCouncilCreditExhausted(false);
                void openCouncil(councilQuestion);
              }}
            />
          )}
        </AnimatePresence>

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Header */}
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-white/[0.06] bg-black/20 backdrop-blur-md shrink-0">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="hidden md:flex p-2 rounded-xl hover:bg-white/10 text-neutral-400 hover:text-white transition-all"
              title={sidebarOpen ? tCommon("close") : tCommon("open")}
            >
              {sidebarOpen
                ? <PanelLeftClose className="w-4 h-4" />
                : <PanelLeftOpen className="w-4 h-4" />}
            </button>

            <div className="flex items-center gap-2.5">
              <Avatar className="h-8 w-8 border border-cyan-500/30 overflow-hidden">
                <div className="w-full h-full bg-[#070A18] flex items-center justify-center">
                  <Image
                    alt="Kalmeron AI"
                    src="/brand/kalmeron-mark.svg"
                    width={32}
                    height={32}
                    className="w-[78%] h-[78%] object-contain"
                  />
                </div>
              </Avatar>
              <div>
                <h2 className="font-bold text-sm text-white leading-tight">{tCommon("appName")}</h2>
                <span className="text-[10px] text-neutral-400">{tDash("subtitle")}</span>
              </div>
            </div>

            {/* Active agent chip */}
            <AnimatePresence>
              {activeAgent && (
                <ActiveAgentChip agent={activeAgent} onClear={() => setActiveAgent(null)} />
              )}
            </AnimatePresence>

            <div className="flex-1" />

            <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              {tCommon("live")}
            </div>

            {messages.length > 0 && (
              <button
                onClick={exportConversation}
                className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-emerald-300 bg-white/5 hover:bg-emerald-500/10 border border-white/10 hover:border-emerald-500/30 px-2.5 py-1.5 rounded-xl transition-all"
                title="تصدير المحادثة"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              onClick={startNewConversation}
              className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1.5 rounded-xl transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tCommon("new")}</span>
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-3 md:px-6 py-4 space-y-6 scrollbar-thin">
            {messages.length === 0 ? (
              <EmptyState onSuggestion={(s) => setInput(s)} />
            ) : (
              messages.map((m, idx) => {
                const isLast = idx === messages.length - 1;
                const isAssistantStreaming = isLoading && isLast && m.role === "assistant";
                return (
                  <MessageBubble
                    key={m.id}
                    m={m}
                    isStreaming={isAssistantStreaming}
                    activePhases={activePhases}
                    onFeedback={onFeedback}
                    onRetry={isFailureBubble(m) ? () => {
                      const lastUser = [...messages].reverse().find((x) => x.role === "user");
                      if (lastUser) void sendMessage(lastUser.content);
                    } : undefined}
                  />
                );
              })
            )}
            <AnimatePresence>
              {chatWaiting && isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex items-center justify-end gap-2 text-[11px] text-indigo-300/70 pr-1"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                  {chatWaiting}
                </motion.div>
              )}
            </AnimatePresence>
            <AnimatePresence>
              {chatCreditExhausted && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="px-2 pb-2"
                >
                  <TurnCounter />
                  <CreditExhaustedBanner
                    remainingBalance={chatCreditBalance}
                    serverMessage={chatRefusalMessage}
                    onRetry={() => setChatCreditExhausted(false)}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            <div ref={scrollRef} className="h-4" />
          </div>

          {/* Input area */}
          <div
            className="shrink-0 border-t border-white/[0.06] bg-black/30 backdrop-blur-md p-3"
            style={{
              paddingBottom: "max(12px, env(safe-area-inset-bottom))",
              marginBottom: "var(--keyboard-offset, 0px)",
            }}
          >
            {/* عدّاد الأسئلة الشهرية: ظاهر دائماً، لا يظهر فقط عند النفاد. */}
            <TurnCounter />

            {/* Quick Prompts — stage-aware, daily rotation */}
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3 justify-center">
                {getDailyPrompts(userStage).map((prompt, i) => {
                  const Icon = prompt.icon;
                  return (
                    <motion.button
                      key={i}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                      type="button"
                      onClick={() => { setInput(prompt.text); textareaRef.current?.focus(); }}
                      className={cn(
                        "flex items-center gap-1.5 text-[11px] px-3 py-1.5 rounded-full border transition-all",
                        chipColorClasses(prompt.color)
                      )}
                    >
                      <Icon className="w-3 h-3" />
                      <span className="max-w-[140px] truncate">{prompt.text}</span>
                    </motion.button>
                  );
                })}

                {/* Council button */}
                <button
                  type="button"
                  onClick={() => void openCouncil()}
                  className="flex items-center gap-1.5 text-[11px] px-3 py-1.5 rounded-full border bg-indigo-500/10 border-indigo-400/30 text-indigo-300 hover:bg-indigo-500/20 transition-all"
                >
                  <Users className="w-3 h-3" />
                  اسأل المجلس
                </button>
              </div>
            )}

            {/* Compact Council button when chat is active */}
            {messages.length > 0 && (
              <div className="flex justify-end mb-2">
                <button
                  type="button"
                  onClick={() => void openCouncil()}
                  className="flex items-center gap-1.5 text-[11px] px-3 py-1.5 rounded-full border bg-indigo-500/10 border-indigo-400/30 text-indigo-300 hover:bg-indigo-500/20 transition-all"
                >
                  <Users className="w-3 h-3" />
                  اسأل المجلس
                </button>
              </div>
            )}

            {/* PDF context badge */}
            {pdfContext && (
              <div className="mb-2 px-3 py-2 bg-blue-500/10 border border-blue-500/20 rounded-xl flex items-center gap-2 text-xs text-blue-300">
                {isUploading ? (
                  <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                ) : (
                  <FileText className="h-3 w-3 shrink-0" />
                )}
                <span className="flex-1 truncate">{pdfFilename || "PDF"}</span>
                <span className="text-blue-500 shrink-0">{pdfContext.length.toLocaleString()} حرف</span>
                <Button
                  variant="ghost" size="icon"
                  className="h-5 w-5"
                  onClick={() => { setPdfContext(null); setPdfFilename(""); }}
                  title={tChat("actions.removeAttachment")}
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            )}

            {/* Upload in progress */}
            {isUploading && !pdfContext && (
              <div className="mb-2 px-3 py-2 bg-indigo-500/10 border border-indigo-500/20 rounded-xl flex items-center gap-2 text-xs text-indigo-300">
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                <span>جاري استخراج محتوى الـ PDF...</span>
              </div>
            )}

            <input
              aria-label="رفع ملف"
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              className="hidden"
              accept=".pdf"
            />

            <div className="relative">
              {/* Slash command menu */}
              <AnimatePresence>
                {slashQuery !== null && (
                  <SlashCommandMenu
                    query={slashQuery}
                    onSelect={applySlashCommand}
                    onClose={() => setSlashQuery(null)}
                  />
                )}
              </AnimatePresence>

              {/* Saved prompts panel */}
              {showSavedPrompts && (
                <SavedPromptsPanel
                  prompts={savedPrompts}
                  onSelect={(text) => { setInput(text); textareaRef.current?.focus(); }}
                  onDelete={deleteSavedPrompt}
                  onClose={() => setShowSavedPrompts(false)}
                />
              )}

              <form
                onSubmit={onFormSubmit}
                className="relative flex items-end gap-2 bg-white/[0.04] border border-white/10 rounded-2xl p-2 focus-within:border-indigo-500/40 transition-all shadow-lg"
              >
                <Button
                  type="button" variant="ghost" size="icon"
                  className={cn(
                    "shrink-0 h-9 w-9 rounded-xl transition-all",
                    showSavedPrompts
                      ? "text-amber-400 bg-amber-500/10"
                      : "text-neutral-500 hover:text-amber-400 hover:bg-amber-500/10"
                  )}
                  onClick={() => setShowSavedPrompts((p) => !p)}
                  title="الأسئلة المحفوظة"
                >
                  {showSavedPrompts
                    ? <BookmarkCheck className="h-4 w-4" />
                    : <Bookmark className="h-4 w-4" />}
                </Button>

                <Button
                  type="button" variant="ghost" size="icon"
                  disabled={isUploading || isLoading}
                  className="shrink-0 h-9 w-9 rounded-xl text-neutral-500 hover:text-white hover:bg-white/10"
                  onClick={() => fileInputRef.current?.click()}
                  title={tChat("actions.attach")}
                >
                  {isUploading
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Paperclip className="h-4 w-4" />}
                </Button>

                {input.trim() && !isLoading && (
                  <Button
                    type="button" variant="ghost" size="icon"
                    className="shrink-0 h-9 w-9 rounded-xl text-neutral-500 hover:text-amber-400 hover:bg-amber-500/10 transition-all"
                    onClick={saveCurrentPrompt}
                    title="حفظ هذا السؤال"
                  >
                    <Star className="h-4 w-4" />
                  </Button>
                )}

                <textarea
                  ref={textareaRef}
                  value={input}
                  placeholder={tInput("placeholder")}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  rows={1}
                  className="flex-1 bg-transparent border-none outline-none text-white placeholder-neutral-600 text-sm resize-none py-2 px-2 max-h-40 scrollbar-hide"
                  disabled={isLoading}
                  style={{ height: "auto", minHeight: "36px" }}
                />

                <VoiceInputButton
                  onTranscript={(t) => setInput((cur) => (cur ? cur + " " + t : t))}
                  className="h-9 w-9 text-neutral-500 hover:text-white shrink-0"
                />

                {isLoading ? (
                  <Button
                    type="button"
                    onClick={stopGenerating}
                    title={tChat("actions.stop")}
                    className="h-9 w-9 rounded-xl bg-red-500/80 hover:bg-red-500 text-white shrink-0 border-none"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={!input.trim() && !pdfContext}
                    title={tChat("actions.send")}
                    className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white hover:opacity-90 shrink-0 border-none disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                )}
              </form>

              {/* Hint */}
              <div className="flex items-center justify-center gap-3 mt-2">
                <span className="text-[10px] text-neutral-700">
                  اكتب <span className="text-neutral-500 font-mono">/</span> لأوامر الوكلاء · Shift+Enter سطر جديد
                </span>
                {activeAgent && (
                  <span className="text-[10px] text-indigo-400">
                    ← موجّه إلى: {activeAgent.label}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Alert if Firestore is down */}
      <AnimatePresence>
        {!user && messages.length > 3 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-24 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs px-4 py-2 rounded-full"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            سجّل دخولك لحفظ المحادثة
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}

export default function ChatPage() {
  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <AppShell>
            <ChatSkeleton />
          </AppShell>
        }
      >
        <ChatPageContent />
      </Suspense>
    </ErrorBoundary>
  );
}
