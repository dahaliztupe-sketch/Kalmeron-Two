"use client";

/**
 * Team — the UI for /api/workspaces, which had no caller in the app.
 * ----------------------------------------------------------------
 * One workspace per founder by default, with members and four roles
 * (owner, finance, ops, viewer). Invites go by email because a member is keyed
 * by uid and nobody knows their co-founder's uid; the API resolves it.
 *
 * Authority lives on the server: addMember and removeMember both refuse unless
 * the caller is the workspace owner, so this page only has to show the truth
 * about who is in the workspace and let the owner change it.
 */

import * as React from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/contexts/AuthContext";
import {
  ArrowLeft, Users, Loader2, UserPlus, Trash2, AlertTriangle, ShieldCheck,
} from "lucide-react";
import { WorkspaceInsights } from "./_workspace-insights"; // lexicon-allow: code identifier, not user-facing copy

type Role = "owner" | "finance" | "ops" | "viewer";

interface Workspace {
  id: string;
  name: string;
  ownerUid: string;
}

interface Member {
  uid: string;
  role: Role;
}

const ROLE_LABEL: Record<Role, string> = {
  owner: "مالك",
  finance: "مالية",
  ops: "عمليات",
  viewer: "مشاهدة",
};

export default function TeamPage() {
  const { user } = useAuth();
  const [workspaces, setWorkspaces] = React.useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = React.useState("");
  const [members, setMembers] = React.useState<Member[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<Role>("viewer");
  const [inviting, setInviting] = React.useState(false);
  const [inviteNote, setInviteNote] = React.useState("");

  const authHeaders = React.useCallback(async (): Promise<Record<string, string>> => {
    const token = await user?.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [user]);

  const load = React.useCallback(
    async (wid?: string) => {
      if (!user) return;
      const qs = wid ? `?workspaceId=${encodeURIComponent(wid)}` : "";
      const res = await fetch(`/api/workspaces${qs}`, { headers: await authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذّر تحميل مساحة العمل");
      setWorkspaces(data.workspaces ?? []);
      setMembers(data.members ?? []);
      if (!wid && data.workspaces?.[0]) setWorkspaceId(data.workspaces[0].id);
    },
    [user, authHeaders],
  );

  React.useEffect(() => {
    async function run() {
      try {
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "تعذّر تحميل مساحة العمل");
      } finally {
        setLoading(false);
      }
    }
    void run();
  }, [load]);

  const selectWorkspace = async (wid: string) => {
    setWorkspaceId(wid);
    setMembers([]);
    setInviteNote("");
    try {
      await load(wid);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر تحميل الأعضاء");
    }
  };

  const isOwner = members.some((m) => m.uid === user?.uid && m.role === "owner");

  const invite = async () => {
    if (!user || !workspaceId || !email.trim() || inviting) return;
    setInviting(true);
    setError("");
    setInviteNote("");
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({ op: "invite_by_email", workspaceId, email: email.trim(), role }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "user_not_found") {
          throw new Error("لا يوجد حساب بهذا البريد. يحتاج الشخص إلى إنشاء حساب أولاً، ثم يمكن دعوته.");
        }
        if (data.error === "forbidden") throw new Error("الدعوة متاحة لمالك مساحة العمل فقط.");
        throw new Error(data.error || "فشلت الدعوة");
      }
      setInviteNote("تمت إضافة العضو إلى مساحة العمل.");
      setEmail("");
      await load(workspaceId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "فشلت الدعوة");
    } finally {
      setInviting(false);
    }
  };

  const remove = async (uid: string) => {
    if (!user || !workspaceId) return;
    setError("");
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({ op: "remove_member", workspaceId, targetUid: uid }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "cannot_remove_self_owner") throw new Error("لا يمكنك إزالة نفسك كمالك.");
        throw new Error(data.error || "تعذّرت الإزالة");
      }
      await load(workspaceId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّرت الإزالة");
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
            <Users className="text-cyan-400" size={24} /> الفريق
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
            مساحة عمل واحدة تجمعك بشركائك وفريقك، لكل عضو دور يحدد ما يمكنه فعله.
            الدعوة بالبريد الإلكتروني، والصلاحية لتغيير الأعضاء لمالك المساحة فقط.
          </p>
        </header>

        {error && (
          <p className="mb-4 flex items-start gap-1.5 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-300">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}

        {loading ? (
          <p className="flex items-center gap-2 text-sm text-neutral-500">
            <Loader2 size={14} className="animate-spin" /> جاري التحميل...
          </p>
        ) : (
          <>
            {workspaces.length > 1 && (
              <div className="mb-4">
                <label className="mb-1 block text-xs text-neutral-400">مساحة العمل</label>
                <select
                  value={workspaceId}
                  onChange={(e) => void selectWorkspace(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white focus:border-cyan-400/40 focus:outline-none"
                >
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
            )}

            <section className="mb-6 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5">
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">الأعضاء</h2>
                <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-neutral-400">
                  {members.length}
                </span>
              </div>

              {members.length === 0 ? (
                <p className="text-xs text-neutral-500">لا أعضاء بعد.</p>
              ) : (
                <ul className="space-y-2">
                  {members.map((m) => (
                    <li key={m.uid} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-mono text-[11px] text-white/80" dir="ltr">{m.uid}</span>
                        <span className="shrink-0 rounded-md bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-300">
                          {ROLE_LABEL[m.role] ?? m.role}
                        </span>
                        {m.uid === user?.uid && (
                          <span className="shrink-0 text-[10px] text-neutral-500">أنت</span>
                        )}
                      </div>
                      {isOwner && m.role !== "owner" && (
                        <button
                          onClick={() => void remove(m.uid)}
                          className="shrink-0 text-neutral-500 transition-colors hover:text-rose-400"
                          aria-label="إزالة العضو"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5">
              <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
                <UserPlus size={14} className="text-cyan-400" /> دعوة عضو
              </h2>
              <p className="mb-3 flex items-center gap-1.5 text-[11px] text-neutral-500">
                <ShieldCheck size={11} /> يحتاج المدعو إلى حساب على Kalmeron بنفس البريد.
              </p>

              {!isOwner ? (
                <p className="text-xs text-neutral-500">الدعوة متاحة لمالك مساحة العمل فقط.</p>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="بريد العضو"
                    type="email"
                    dir="ltr"
                    className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-white/25 focus:border-cyan-400/40 focus:outline-none"
                  />
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white focus:border-cyan-400/40 focus:outline-none"
                  >
                    <option value="viewer">مشاهدة</option>
                    <option value="finance">مالية</option>
                    <option value="ops">عمليات</option>
                    <option value="owner">مالك</option>
                  </select>
                  <button
                    onClick={() => void invite()}
                    disabled={inviting || !email.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-cyan-500 disabled:opacity-50"
                  >
                    {inviting ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
                    دعوة
                  </button>
                </div>
              )}

              {inviteNote && <p className="mt-3 text-xs text-emerald-400">{inviteNote}</p>}
            </section>

            <WorkspaceInsights workspaceId={workspaceId} />
          </>
        )}
      </main>
    </AppShell>
  );
}
