"use client";

/**
 * Document library — the UI for the RAG routes that already existed.
 * ----------------------------------------------------------------
 * Upload PDF/XLSX/CSV/text, see what is stored, search it by meaning, and
 * delete a document. Everything here talks to /api/rag/*, which was fully
 * implemented but had no caller anywhere in the app.
 *
 * Honest failure states matter here: semantic search needs an embedding key
 * and a Firestore vector index. When either is missing the API answers 503 and
 * this page says so plainly instead of showing an empty result as "no matches".
 */

import * as React from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/contexts/AuthContext";
import {
  ArrowLeft, BookOpen, Upload, Loader2, Trash2, Search, FileText, AlertTriangle,
} from "lucide-react";

interface LibraryDocument {
  documentId: string;
  documentName: string;
  chunks: number;
  source: string;
}

interface Citation {
  documentId: string;
  documentName: string;
  chunkIndex: number;
  text: string;
  similarity: number;
}

const SOURCE_LABEL: Record<string, string> = {
  pdf: "PDF",
  xlsx: "Excel",
  csv: "CSV",
  text: "نص",
};

export default function LibraryPage() {
  const { user } = useAuth();
  const [documents, setDocuments] = React.useState<LibraryDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = React.useState(true);
  // A failed read used to render as the empty state, which tells the user their
  // documents are gone. It is a failed request, and it says so.
  const [docsError, setDocsError] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [citations, setCitations] = React.useState<Citation[] | null>(null);
  const [searchError, setSearchError] = React.useState("");
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const authHeaders = React.useCallback(async (): Promise<Record<string, string>> => {
    const token = await user?.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [user]);

  // No synchronous setState here: the effect calls this, and a state write
  // before the first await would make the initial render loop.
  const loadDocuments = React.useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/rag/documents", { headers: await authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذّر تحميل المستندات");
      setDocuments(data.documents ?? []);
      setDocsError("");
    } catch {
      setDocuments([]);
      setDocsError("تعذّر تحميل مستنداتك. هذه ليست مكتبة فارغة: الطلب فشل. أعد تحميل الصفحة.");
    } finally {
      setLoadingDocs(false);
    }
  }, [user, authHeaders]);

  React.useEffect(() => {
    async function run() {
      await loadDocuments();
    }
    void run();
  }, [loadDocuments]);

  const handleUpload = async (file: File) => {
    if (!user || uploading) return;
    setUploading(true);
    setUploadError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/rag/ingest", {
        method: "POST",
        headers: await authHeaders(),
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "embedding_service_unavailable" || data.error === "embedding_auth_error") {
          throw new Error("خدمة التضمين (embeddings) غير متاحة الآن، فلا يمكن فهرسة المستند. الملف لم يُحفظ.");
        }
        if (data.error === "embedding_quota_exceeded") {
          throw new Error("تجاوزنا حصة التضمين المسموح بها الآن. حاول لاحقاً.");
        }
        throw new Error(data.error || "فشل رفع الملف");
      }
      await loadDocuments();
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "فشل رفع الملف");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (documentId: string) => {
    if (!user) return;
    try {
      const res = await fetch(`/api/rag/documents?documentId=${encodeURIComponent(documentId)}`, {
        method: "DELETE",
        headers: await authHeaders(),
      });
      if (!res.ok) throw new Error("delete_failed");
      setDocuments((prev) => prev.filter((d) => d.documentId !== documentId));
      setCitations((prev) => prev?.filter((c) => c.documentId !== documentId) ?? null);
    } catch {
      setUploadError("تعذّر حذف المستند. حاول مرة أخرى.");
    }
  };

  const handleSearch = async () => {
    if (!user || !query.trim() || searching) return;
    setSearching(true);
    setSearchError("");
    setCitations(null);
    try {
      const res = await fetch("/api/rag/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({ query: query.trim(), topK: 5 }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 503) {
          throw new Error("البحث الدلالي غير مفعّل بعد: يحتاج فهرس Firestore المتجهي (vector index) أو مفتاح التضمين. الرفع والحفظ يعملان، والبحث لا.");
        }
        if (res.status === 429) throw new Error("عدد كبير من الطلبات. انتظر دقيقة.");
        throw new Error(data.error || "فشل البحث");
      }
      setCitations(data.citations ?? []);
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : "فشل البحث");
    } finally {
      setSearching(false);
    }
  };

  return (
    <AppShell>
      <main dir="rtl" className="mx-auto max-w-4xl px-5 py-8 md:px-8 md:py-12">
        <header className="mb-8">
          <Link href="/dashboard" className="mb-3 inline-flex items-center gap-1 text-sm text-neutral-400 hover:text-white">
            <ArrowLeft size={16} /> لوحة التحكم
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold md:text-3xl">
            <BookOpen className="text-cyan-400" size={24} /> مكتبة المستندات
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
            ارفع مستنداتك (PDF أو Excel أو CSV أو نص) واسأل عنها. الملفات تُقسَّم إلى مقاطع وتُفهرَس
            بحيث يجد البحث المعنى لا الكلمة فقط.
          </p>
        </header>

        <section className="mb-6 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">مستنداتك</h2>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.csv,.txt,application/pdf,text/plain,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUpload(f);
                }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || !user}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-cyan-500 disabled:opacity-50"
              >
                {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                {uploading ? "جاري الفهرسة..." : "رفع مستند"}
              </button>
            </div>
          </div>

          {uploadError && (
            <p className="mb-3 flex items-start gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-[11px] text-amber-300">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {uploadError}
            </p>
          )}

          {loadingDocs ? (
            <p className="flex items-center gap-2 text-xs text-neutral-500">
              <Loader2 size={12} className="animate-spin" /> جاري التحميل...
            </p>
          ) : docsError ? (
            <p className="flex items-start gap-1.5 rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5 text-[11px] text-rose-300">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {docsError}
            </p>
          ) : documents.length === 0 ? (
            <p className="text-xs text-neutral-500">لا مستندات بعد. ارفع ملفاً ليظهر هنا.</p>
          ) : (
            <ul className="space-y-2">
              {documents.map((d) => (
                <li key={d.documentId} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText size={14} className="shrink-0 text-cyan-400" />
                    <span className="truncate text-xs text-white/90">{d.documentName}</span>
                    <span className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-neutral-400">
                      {SOURCE_LABEL[d.source] ?? d.source} · {d.chunks} مقطع
                    </span>
                  </div>
                  <button
                    onClick={() => void handleDelete(d.documentId)}
                    className="shrink-0 text-neutral-500 transition-colors hover:text-rose-400"
                    aria-label={`حذف ${d.documentName}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">اسأل مستنداتك</h2>
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void handleSearch(); }}
              placeholder="مثال: ما شروط الإنهاء في عقد الشريك؟"
              className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-white/25 focus:border-cyan-400/40 focus:outline-none"
            />
            <button
              onClick={() => void handleSearch()}
              disabled={searching || !query.trim() || !user}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white transition-colors hover:bg-white/10 disabled:opacity-50"
            >
              {searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              ابحث
            </button>
          </div>

          {searchError && (
            <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-[11px] text-amber-300">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {searchError}
            </p>
          )}

          {citations && citations.length === 0 && !searchError && (
            <p className="mt-3 text-xs text-neutral-500">لا مقاطع مطابقة في مستنداتك.</p>
          )}

          {citations && citations.length > 0 && (
            <ul className="mt-4 space-y-3">
              {citations.map((c, i) => (
                <li key={`${c.documentId}-${c.chunkIndex}-${i}`} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-neutral-500">
                    <span className="truncate">{c.documentName} · مقطع {c.chunkIndex + 1}</span>
                    <span className="shrink-0">تشابه {Math.round(c.similarity * 100)}%</span>
                  </div>
                  <p className="text-xs leading-relaxed text-white/80">{c.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </AppShell>
  );
}
