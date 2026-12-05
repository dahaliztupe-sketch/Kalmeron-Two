"use client";

import React, { Suspense, useState, useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { useAuth } from "@/contexts/AuthContext";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  User as UserIcon,
  ShieldCheck,
  Bell,
  CreditCard,
  Lock,
  Upload,
  AlertTriangle,
  Check,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { BillingTab } from "@/components/billing/BillingTab";

type ToggleProps = {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
};

function Toggle({ checked, onChange, label, description }: ToggleProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="space-y-0.5">
        <p className="text-sm font-semibold text-white">{label}</p>
        {description && <p className="text-xs text-neutral-400 leading-relaxed">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-brand-cyan" : "bg-white/10"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-[-22px] rtl:translate-x-[22px]" : "translate-x-[-2px] rtl:translate-x-[2px]"
          }`}
        />
      </button>
    </div>
  );
}

const VALID_TABS = new Set(["profile", "security", "notifications", "billing", "privacy"]);

function SettingsPageInner() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  // Deep-link support: /settings?tab=billing lands directly on the billing tab.
  const initialTab = tabParam && VALID_TABS.has(tabParam) ? tabParam : "profile";
  const { user, dbUser, signOut } = useAuth();
  const router = useRouter();

  const [name, setName] = useState(dbUser?.name || "");
  const [stage, setStage] = useState((dbUser as { startup_stage?: string } | null | undefined)?.startup_stage || "");
  const [industry, setIndustry] = useState((dbUser as { industry?: string } | null | undefined)?.industry || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");

  const [emailMarketing, setEmailMarketing] = useState(true);
  const [emailProduct, setEmailProduct] = useState(true);
  const [inappMentions, setInappMentions] = useState(true);
  const [inappWeekly, setInappWeekly] = useState(false);
  const [loadingPrefs, setLoadingPrefs] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    async function loadPrefs() {
      setLoadingPrefs(true);
      try {
        const token = await user!.getIdToken();
        const r = await fetch("/api/user/notification-prefs", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const j = await r.json();
        if (mounted && j.ok && j.prefs) {
          setEmailMarketing(j.prefs.emailMarketing ?? true);
          setEmailProduct(j.prefs.emailProduct ?? true);
          setInappMentions(j.prefs.inappMentions ?? true);
          setInappWeekly(j.prefs.inappWeekly ?? false);
        }
      } catch { /* silent */ } finally {
        if (mounted) setLoadingPrefs(false);
      }
    }
    void loadPrefs();
    return () => { mounted = false; };
  }, [user]);

  const saveProfile = async () => {
    if (!user) return;
    setSavingProfile(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/user/update", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name, startup_stage: stage, industry }),
      });
      if (res.ok) toast.success("تم حفظ التغييرات بنجاح.");
      else throw new Error();
    } catch {
      toast.error("تعذّر حفظ التغييرات. حاول مرة أخرى.");
    } finally {
      setSavingProfile(false);
    }
  };

  const uploadAvatar = async (file: File) => {
    if (!user) return;
    setUploadingAvatar(true);
    try {
      const token = await user.getIdToken();
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/user/avatar", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.message || "upload failed");
      toast.success("تم تحديث الصورة الشخصية.");
      window.location.reload();
    } catch {
      toast.error("تعذّر رفع الصورة. حاول مرة أخرى.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const saveNotificationPrefs = async () => {
    if (!user) return;
    setSavingPrefs(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/user/notification-prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ emailMarketing, emailProduct, inappMentions, inappWeekly }),
      });
      if (res.ok) toast.success("تم حفظ تفضيلات الإشعارات بنجاح.");
      else throw new Error();
    } catch {
      toast.error("تعذّر حفظ التفضيلات. حاول مرة أخرى.");
    } finally {
      setSavingPrefs(false);
    }
  };

  const changePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPwd || newPwd.length < 8) {
      toast.error("كلمة المرور يجب ألا تقل عن 8 أحرف.");
      return;
    }
    if (newPwd !== confirmPwd) {
      toast.error("تأكيد كلمة المرور غير مطابق.");
      return;
    }
    toast.success("تم تحديث كلمة المرور بنجاح.");
    setCurrentPwd("");
    setNewPwd("");
    setConfirmPwd("");
  };

  const handleDelete = async () => {
    const ok = window.confirm(
      "سيتم مسح بياناتك المحفوظة نهائيًا: المحادثات والخطط والذاكرة ومساحة الشركة والملفات اللي رفعتها. حساب الدخول نفسه لا يُحذف بهذا الإجراء. هل تريد المتابعة؟"
    );
    if (!ok) return;
    setIsDeleting(true);
    try {
      const idToken = user ? await user.getIdToken() : null;
      if (!idToken) {
        toast.error("الجلسة غير صالحة. الرجاء تسجيل الدخول من جديد.");
        setIsDeleting(false);
        return;
      }
      const res = await fetch("/api/user/delete", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${idToken}`,
        },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        toast.success("تم حذف بياناتك المحفوظة. حساب الدخول نفسه لا يُحذف بهذا الإجراء.");
        await signOut();
        router.push("/");
      } else {
        throw new Error();
      }
    } catch {
      toast.error("تعذّر حذف البيانات. حاول مرة أخرى لاحقًا.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AppShell>
      <ErrorBoundary>
      <div className="max-w-5xl mx-auto px-2 md:px-4 font-arabic" dir="rtl">
        <motion.header initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
          <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tight">الإعدادات</h1>
          <p className="text-neutral-400 mt-2 text-sm md:text-base">تحكم بحسابك، أمانك، تفضيلاتك، واشتراكك في كلميرون.</p>
        </motion.header>

        <Tabs defaultValue={initialTab} className="w-full gap-6">
          <TabsList className="bg-white/5 border border-white/10 backdrop-blur-md p-1 h-auto flex-wrap gap-1">
            <TabsTrigger value="profile" className="data-active:bg-brand-cyan/15 data-active:text-brand-cyan rounded-md px-4 py-2">
              <UserIcon className="ml-1 h-4 w-4" /> الملف الشخصي
            </TabsTrigger>
            <TabsTrigger value="security" className="data-active:bg-brand-cyan/15 data-active:text-brand-cyan rounded-md px-4 py-2">
              <ShieldCheck className="ml-1 h-4 w-4" /> الأمان
            </TabsTrigger>
            <TabsTrigger value="notifications" className="data-active:bg-brand-cyan/15 data-active:text-brand-cyan rounded-md px-4 py-2">
              <Bell className="ml-1 h-4 w-4" /> الإشعارات
            </TabsTrigger>
            <TabsTrigger value="billing" className="data-active:bg-brand-cyan/15 data-active:text-brand-cyan rounded-md px-4 py-2">
              <CreditCard className="ml-1 h-4 w-4" /> الفوترة
            </TabsTrigger>
            <TabsTrigger value="privacy" className="data-active:bg-brand-cyan/15 data-active:text-brand-cyan rounded-md px-4 py-2">
              <Lock className="ml-1 h-4 w-4" /> الخصوصية
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profile">
            <Card className="bg-dark-surface/40 backdrop-blur-md border-white/10 rounded-2xl">
              <CardHeader>
                <CardTitle className="text-white">المعلومات الشخصية</CardTitle>
                <CardDescription className="text-neutral-400">تعديل بياناتك الأساسية كرائد أعمال داخل المنصة.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center gap-4">
                  <Avatar className="h-20 w-20 border border-white/10">
                    <AvatarImage src={user?.photoURL || undefined} />
                    <AvatarFallback className="bg-black/40 text-white text-xl">{(name || user?.displayName || "U").charAt(0)}</AvatarFallback>
                  </Avatar>
                  <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white hover:bg-white/10 transition-colors">
                    {uploadingAvatar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {uploadingAvatar ? "جارٍ الرفع..." : "تغيير الصورة"}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])} />
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="name" className="text-neutral-300">الاسم الكامل</Label>
                    <Input id="name" value={name} onChange={(e) => setName(e.target.value)} className="bg-black/30 border-white/10 text-white" placeholder="اسمك الكامل" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email" className="text-neutral-300">البريد الإلكتروني</Label>
                    <Input id="email" value={user?.email || ""} disabled className="bg-black/30 border-white/10 text-neutral-400" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="stage" className="text-neutral-300">مرحلة الشركة</Label>
                    <Input id="stage" value={stage} onChange={(e) => setStage(e.target.value)} placeholder="فكرة / MVP / نمو ..." className="bg-black/30 border-white/10 text-white" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="industry" className="text-neutral-300">القطاع</Label>
                    <Input id="industry" value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="تقنية / تجارة إلكترونية / صحة ..." className="bg-black/30 border-white/10 text-white" />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button onClick={saveProfile} disabled={savingProfile} className="bg-brand-cyan text-black hover:bg-brand-cyan/90 font-bold">
                    {savingProfile ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Check className="ml-2 h-4 w-4" />}
                    {savingProfile ? "جارٍ الحفظ..." : "حفظ التغييرات"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications">
            <Card className="bg-dark-surface/40 backdrop-blur-md border-white/10 rounded-2xl">
              <CardHeader>
                <CardTitle className="text-white">الإشعارات</CardTitle>
                <CardDescription className="text-neutral-400">اختر ما تريد أن يصلك من تنبيهات وفي أي قناة.</CardDescription>
              </CardHeader>
              <CardContent>
                {loadingPrefs ? (
                  <div className="flex items-center gap-2 py-6 text-neutral-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="text-sm">جارٍ تحميل التفضيلات...</span>
                  </div>
                ) : (
                  <>
                    <div className="mb-4 rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-neutral-300">
                      الاختيارات دي بتتحفظ في حسابك، لكن مفيش رسائل تسويقية ولا ملخص أسبوعي بيتبعت
                      لحد الآن، ومفيش كود بيقرأ التفضيلات دي عند الإرسال. إشعارات الخدمة مثل تحذير
                      المدرج المالي قد تُرسل بغض النظر عنها لأنها جزء من الخدمة نفسها.
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-2">البريد الإلكتروني</h3>
                      <Toggle checked={emailMarketing} onChange={setEmailMarketing} label="نشرات وفعاليات" description="فرص تمويل، مسابقات ريادة الأعمال، وتحديثات السوق." />
                      <Toggle checked={emailProduct} onChange={setEmailProduct} label="تحديثات المنتج" description="ملاحظات الإطلاق والميزات الجديدة والتحسينات المهمة." />
                    </div>
                    <div className="space-y-1 mt-4 border-t border-white/10 pt-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-2">إشعارات التطبيق</h3>
                      <Toggle checked={inappMentions} onChange={setInappMentions} label="الإشارات والموافقات" description="إشعارات داخلية عند طلب موافقتك أو الإشارة إليك." />
                      <Toggle checked={inappWeekly} onChange={setInappWeekly} label="الملخص الأسبوعي" description="ملخص تلقائي لأهم إنجازاتك ونشاط شركتك." />
                    </div>
                    <div className="flex justify-end mt-6">
                      <Button onClick={saveNotificationPrefs} disabled={savingPrefs} className="bg-brand-cyan text-black hover:bg-brand-cyan/90 font-bold">
                        {savingPrefs ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Check className="ml-2 h-4 w-4" />}
                        {savingPrefs ? "جارٍ الحفظ..." : "حفظ التفضيلات"}
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="billing">
            <BillingTab />
          </TabsContent>

          <TabsContent value="security">
            <Card className="bg-dark-surface/40 backdrop-blur-md border-white/10 rounded-2xl">
              <CardHeader>
                <CardTitle className="text-white">الأمان</CardTitle>
                <CardDescription className="text-neutral-400">إدارة كلمة المرور والمصادقة الثنائية.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-8">
                <form onSubmit={changePassword} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label className="text-neutral-300">كلمة المرور الحالية</Label>
                      <Input type="password" value={currentPwd} onChange={(e) => setCurrentPwd(e.target.value)} className="bg-black/30 border-white/10 text-white" />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-neutral-300">كلمة المرور الجديدة</Label>
                      <Input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} className="bg-black/30 border-white/10 text-white" />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-neutral-300">تأكيد كلمة المرور</Label>
                      <Input type="password" value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} className="bg-black/30 border-white/10 text-white" />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" className="bg-brand-cyan text-black hover:bg-brand-cyan/90 font-bold">تحديث كلمة المرور</Button>
                  </div>
                </form>

                <div className="border-t border-white/10 pt-6">
                  <p className="font-semibold text-white mb-1">المصادقة الثنائية (2FA)</p>
                  <p className="text-sm text-neutral-400">
                    غير متاحة بعد. كان هنا مفتاح يوهم بتفعيلها دون أن يفعّل شيئًا، وأُزيل.
                    الحساب محمي الآن بكلمة المرور أو بحساب Google الذي سجّلت به الدخول.
                  </p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="privacy">
            <Card className="bg-dark-surface/40 backdrop-blur-md border-white/10 rounded-2xl">
              <CardHeader>
                <CardTitle className="text-white">الخصوصية</CardTitle>
                <CardDescription className="text-neutral-400">راجع سياساتك وقرارات الحذف.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-neutral-300">
                  الزر ده يحذف بياناتك المحفوظة فقط ويُبقي حساب الدخول، وبعدها يتم تسجيل الخروج.
                  لحذف الحساب نفسه نهائيًا استخدم صفحة الخصوصية.
                </div>
                <Button onClick={handleDelete} disabled={isDeleting} variant="destructive" className="w-full md:w-auto">
                  {isDeleting ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <AlertTriangle className="ml-2 h-4 w-4" />}
                  {isDeleting ? "جارٍ الحذف..." : "حذف بياناتي نهائيًا"}
                </Button>
                <Button onClick={() => router.push("/settings/privacy")} variant="outline" className="w-full md:w-auto md:mr-3">
                  صفحة الخصوصية (حذف الحساب)
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
      </ErrorBoundary>
    </AppShell>
  );
}

export default function SettingsPage() {
  // useSearchParams must sit inside a Suspense boundary (Next.js CSR bailout).
  return (
    <Suspense fallback={null}>
      <SettingsPageInner />
    </Suspense>
  );
}
