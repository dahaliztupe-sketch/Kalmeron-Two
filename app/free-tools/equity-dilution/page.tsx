import type { Metadata } from "next";
import DilutionClient from "./_client";

export const metadata: Metadata = {
  title: "حاسبة تخفيف الملكية للشركات الناشئة | كلميرون",
  description:
    "اعرف قبل الجولة كم سهمًا ستفقد: أدخل أسهمك وإجمالي الأسهم وقيمة الجولة، واعرف سعر السهم والأسهم الجديدة ونسبتك بعد الجولة. أداة مجانية بدون تسجيل.",
  alternates: { canonical: "/free-tools/equity-dilution" },
  openGraph: {
    // lexicon-allow
    title: "حاسبة تخفيف الملكية — كلميرون",
    description: "كم ستخسر من شركتك في الجولة القادمة؟ احسبها قبل أن توقّع.",
    locale: "ar_EG",
    type: "website",
  },
};

export default function Page() {
  return <DilutionClient />;
}
