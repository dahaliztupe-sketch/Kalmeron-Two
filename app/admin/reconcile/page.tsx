import type { Metadata } from "next";
import PageClient from "./_page-client";

export const metadata: Metadata = {
  title: "مطابقة الأرصدة",
  description: "ما ستفعله مهمة المطابقة الليلية بالأرصدة — قراءة فقط",
};

export default function Page() {
  return (
    <>
      <h1 className="sr-only">مطابقة الأرصدة</h1>
      <PageClient />
    </>
  );
}
