"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, AlertTriangle, Calculator, TrendingDown } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { computeDilution, fmtPct, type DilutionInputs } from "@/src/lib/equity/dilution";
import { usePersistedInputs } from "@/src/lib/free-tools/use-persisted-inputs";

const fmtNum = (n: number) => new Intl.NumberFormat("ar-EG").format(Math.round(n));

const ZERO: DilutionInputs = {
  ownShares: 0,
  totalShares: 0,
  investmentEgp: 0,
  preMoneyEgp: 0,
};

export default function DilutionClient() {
  const [inputs, setInputs, resetInputs] = usePersistedInputs<DilutionInputs>(
    "kalmeron:equity-dilution:v1",
    ZERO,
  );
  const r = useMemo(() => computeDilution(inputs), [inputs]);

  const setField = (field: keyof DilutionInputs, value: number) =>
    setInputs((prev) => ({ ...prev, [field]: value }));

  const tone =
    r.kind === "ok"
      ? "from-indigo-500/20 to-cyan-500/10 border-indigo-500/30"
      : "from-neutral-700/30 to-neutral-700/10 border-white/10";

  return (
    <div dir="rtl" className="min-h-screen bg-[#0B1020] text-white">
      <header className="border-b border-white/10">
        <div className="max-w-4xl mx-auto px-5 py-4 flex items-center justify-between">
          <BrandLogo />
          <Link
            href="/auth/signup"
            className="text-sm px-4 py-2 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 hover:bg-indigo-500/30 transition"
          >
            ابدأ الآن
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-12">
        <div className="inline-flex items-center gap-2 text-xs text-indigo-300 bg-indigo-500/10 border border-indigo-400/20 rounded-full px-3 py-1 mb-5">
          <Calculator className="w-3.5 h-3.5" /> أداة مجانية — بدون تسجيل
        </div>
        <h1 className="text-3xl md:text-4xl font-extrabold leading-tight mb-3">
          حاسبة تخفيف الملكية
        </h1>
        <p className="text-white/70 mb-8 leading-relaxed">
          قبل أن توقّع جولة، اعرف بالضبط كم سهمًا ستدخل الشركة وكم ستبقى لك. أربعة أرقام
          تكفي: أسهمك، إجمالي الأسهم، مبلغ الجولة، والتقييم قبل الجولة.
        </p>

        <div className="grid sm:grid-cols-2 gap-4 mb-8">
          <Field label="أسهمك الآن" value={inputs.ownShares} onChange={(v) => setField("ownShares", v)} placeholder="6,000,000" />
          <Field label="إجمالي الأسهم قبل الجولة" value={inputs.totalShares} onChange={(v) => setField("totalShares", v)} placeholder="10,000,000" />
          <Field label="مبلغ الجولة (ج.م)" value={inputs.investmentEgp} onChange={(v) => setField("investmentEgp", v)} placeholder="10,000,000" />
          <Field label="التقييم قبل الجولة (ج.م)" value={inputs.preMoneyEgp} onChange={(v) => setField("preMoneyEgp", v)} placeholder="40,000,000" />
        </div>

        <div className="flex items-center justify-between gap-3 mb-8 text-xs text-white/45">
          <span>أرقامك تبقى في هذا المتصفح فقط، ولا تُرسل إلى أي خادم.</span>
          <button
            type="button"
            onClick={resetInputs}
            className="shrink-0 underline underline-offset-4 hover:text-white/70 transition-colors"
          >
            امسح الأرقام
          </button>
        </div>

        <section
          role="status"
          aria-live="polite"
          className={`rounded-2xl border bg-gradient-to-br p-6 mb-6 ${tone}`}
        >
          {r.kind === "empty" && (
            <div className="text-white/70">أدخل أرقامك للبدء.</div>
          )}
          {r.kind === "noShares" && (
            <div className="flex items-start gap-2 text-amber-300">
              <AlertTriangle className="w-5 h-5 mt-0.5" />
              <span>إجمالي الأسهم يجب أن يكون أكبر من صفر — بدونه لا يوجد سعر للسهم.</span>
            </div>
          )}
          {r.kind === "noValuation" && (
            <div className="flex items-start gap-2 text-amber-300">
              <AlertTriangle className="w-5 h-5 mt-0.5" />
              <span>التقييم قبل الجولة يجب أن يكون أكبر من صفر — بدونه لا يمكن حساب سعر السهم.</span>
            </div>
          )}
          {r.kind === "ok" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <TrendingDown className="w-6 h-6 text-indigo-300 shrink-0" />
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-2xl font-extrabold">
                  <span className="text-white/50 text-base font-bold">قبل الجولة</span>
                  <span className="whitespace-nowrap">{fmtPct(r.ownPctBefore)}</span>
                  <span className="text-white/50 text-base font-bold">وبعدها</span>
                  <span className="whitespace-nowrap">{fmtPct(r.ownPctAfter)}</span>
                </div>
              </div>
              <div className="text-sm text-white/70 leading-7">
                تخسر {r.dilutionPoints.toFixed(1)} نقطة مئوية من ملكيتك، ويأخذ المستثمر{" "}
                {fmtPct(r.investorPct)}.
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <Row label="سعر السهم" value={`${fmtNum(r.pricePerShare)} ج.م`} />
                <Row label="أسهم جديدة تُصدر" value={fmtNum(r.newShares)} />
                <Row label="إجمالي الأسهم بعد الجولة" value={fmtNum(r.postTotalShares)} />
                <Row label="التقييم بعد الجولة" value={`${fmtNum(r.postMoneyEgp)} ج.م`} />
              </div>
            </div>
          )}
        </section>

        <p className="text-xs text-white/40 mb-8 leading-6">
          الحساب يفترض جولة بسيطة: أسهم عادية، بلا سقف أو خصم أو أسهم محفوظة. الجولات الحقيقية
          تتأثر بشروط إضافية، وهذه أداة تقدير لا نصيحة استثمارية.
        </p>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-semibold mb-1">جاهز تحسب الجدول كاملًا؟</div>
            <div className="text-sm text-white/60">
              نزّل قالب جدول الملكية كملف Excel بمعادلات، أو احفظ أرقامك في حسابك.
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href="/api/templates/cap-table/download"
              className="px-5 py-2.5 rounded-xl border border-white/15 text-sm font-bold hover:bg-white/5 transition"
            >
              نزّل جدول الملكية
            </a>
            <Link
              href="/auth/signup"
              className="px-5 py-2.5 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-sm font-bold hover:bg-indigo-500/30 transition flex items-center gap-2"
            >
              احفظ أرقامك <ArrowLeft className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  placeholder: string;
}) {
  return (
    <label className="block">
      <span className="block text-xs text-white/60 mb-1.5">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={value || ""}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        placeholder={placeholder}
        className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400/50 focus:bg-white/[0.07] transition-colors text-base"
      />
    </label>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <span className="text-white/60 shrink-0">{label}</span>
      <span className="font-bold whitespace-nowrap">{value}</span>
    </div>
  );
}
