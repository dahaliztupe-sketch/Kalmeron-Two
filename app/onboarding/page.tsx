import type { Metadata } from "next";
import PageClient from "./_page-client";

export const metadata: Metadata = {
  title: "الإعداد الأوّل | ابدأ مع كلميرون في دقائق",
  description: "أكمل إعداد حسابك في كلميرون: أضف معلومات مشروعك واختر مرحلتك لتبدأ التحقق من فكرتك.",
};

export default function Page() {
  return <PageClient />;
}
