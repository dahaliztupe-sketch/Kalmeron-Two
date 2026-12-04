import type { Metadata } from "next";
import PublicRunwayPage from "./_client";
import { sanitizeJsonLd } from "@/src/lib/security/safe-json-ld";
import { freeToolSchema, freeToolsBreadcrumbs } from "@/src/lib/seo/free-tools-schema";

export const metadata: Metadata = {
  title: "حاسبة Runway مجانية للشركات الناشئة المصرية | كلميرون",
  description:
    "احسب خلال ثوانٍ كم شهراً يبقى فيها رصيدك قبل النفاد، واحصل على ٣ توصيات عملية فوراً. أداة مجانية بدون تسجيل من كلميرون — للمؤسّسين المصريّين.",
  alternates: { canonical: "/free-tools/cash-runway" },
  openGraph: {
    // lexicon-allow
    title: "حاسبة Cash Runway مجانية — كلميرون",
    description:
      "اعرف كم شهراً يكفي رصيدك واحصل على توصيات فورية لإطالة المدّة.",
    locale: "ar_EG",
    type: "website",
  },
};

const JSON_LD = [
  freeToolSchema({
    name: "حاسبة السيولة",
    description:
      "احسب كم شهرًا يبقى رصيدك قبل النفاد واحصل على خطوات لإطالة المدة.",
    path: "/free-tools/cash-runway",
  }),
  freeToolsBreadcrumbs([
    { name: "الرئيسية", path: "/" },
    { name: "الأدوات المجانية", path: "/free-tools" },
    { name: "حاسبة السيولة" },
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
      <PublicRunwayPage />
    </>
  );
}
