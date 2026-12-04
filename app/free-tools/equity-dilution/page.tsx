import type { Metadata } from "next";
import DilutionClient from "./_client";
import { sanitizeJsonLd } from "@/src/lib/security/safe-json-ld";
import { freeToolSchema, freeToolsBreadcrumbs } from "@/src/lib/seo/free-tools-schema";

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

const JSON_LD = [
  freeToolSchema({
    name: "حاسبة تخفيف الملكية",
    description:
      "احسب سعر السهم والأسهم الجديدة ونسبتك بعد الجولة قبل أن توقّع.",
    path: "/free-tools/equity-dilution",
  }),
  freeToolsBreadcrumbs([
    { name: "الرئيسية", path: "/" },
    { name: "الأدوات المجانية", path: "/free-tools" },
    { name: "حاسبة تخفيف الملكية" },
  ]),
];

export default function Page() {
  return (
    <>
      {JSON_LD.map((node, i) => (
        <script
          key={i}
          type="application/ld+json"
          // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml -- sanitizeJsonLd escapes the payload
          dangerouslySetInnerHTML={{ __html: sanitizeJsonLd(node) }}
        />
      ))}
      <DilutionClient />
    </>
  );
}
