import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquareHeart, ArrowLeft } from "lucide-react";
import { PublicShell } from "@/components/layout/PublicShell";
import { FeedbackForm } from "@/components/marketing/FeedbackForm";

export const metadata: Metadata = {
  title: "شاركنا ملاحظاتك — كلميرون",
  description:
    "قناة ملاحظات فقط: أخبرنا ما الذي يعمل وما الذي لا يعمل. نقرأ كل الرسائل لكن لا نعد برد.",
  alternates: { canonical: "/feedback" },
  openGraph: {
    url: "/feedback",
  },
};

export default function FeedbackPage() {
  return (
    <PublicShell>
      <div dir="rtl" className="max-w-2xl mx-auto px-4 md:px-8 py-16 md:py-24">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-neutral-400 hover:text-white mb-8"
        >
          <ArrowLeft className="w-4 h-4 icon-flip" />
          الرئيسية
        </Link>

        <header className="mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-300 text-xs mb-6">
            <MessageSquareHeart className="w-3.5 h-3.5" />
            ملاحظاتك تهمنا
          </div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-4">
            شاركنا ملاحظاتك
          </h1>
          <p className="text-neutral-400 leading-relaxed">
            هذه قناة ملاحظات فقط، وليست قناة دعم فنّي. نقرأ كل الرسائل ونستخدمها
            لتحسين المنتج، لكن لا نعد برد أو بوقت استجابة محدد. إذا تركت بريدك
            الإلكتروني قد نتواصل معك، وقد لا نفعل.
          </p>
        </header>

        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 md:p-8">
          <FeedbackForm />
        </section>
      </div>
    </PublicShell>
  );
}
