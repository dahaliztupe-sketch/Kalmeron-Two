import type { Metadata } from "next";
import PageClient from "./_page-client";

export const metadata: Metadata = {
  // lexicon-allow
  title: "وكلاء Kalmeron الذكيون | من الفكرة إلى الإمبراطورية",
  description: "مساعدون بالذكاء الاصطناعي في المالية، القانون، التسويق، المبيعات، الموارد البشرية، والعمليات — أدوار تجريبية مخرجاتها مسودات غير مراجعة بشرياً.",
  robots: "noindex",
};

export default function Page() {
  return (<><h1 className="sr-only">الوكلاء الذكيون</h1><PageClient  /></>);
}
