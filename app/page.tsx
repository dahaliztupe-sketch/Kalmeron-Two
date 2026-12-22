import PageClient from "./_page-client";
import { SITE_URL } from "@/src/lib/site";

// Homepage inherits title/description from root generateMetadata (see layout).
// FAQ structured data lives here only, not in the root layout, so it is not
// repeated on every page.
const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE_URL}/#faq`,
  mainEntity: [
    { "@type": "Question", name: "ما هو كلميرون؟", acceptedAnswer: { "@type": "Answer", text: "كلميرون أداة تجريبية بالعربية تساعد صاحب الفكرة على فحصها وإعداد مسودات أولية. المخرجات من نموذج ذكاء اصطناعي وتحتاج مراجعة بشرية." } },
    { "@type": "Question", name: "هل كلميرون مجاني؟", acceptedAnswer: { "@type": "Answer", text: "كلميرون تجريبي حالياً ولا توجد بوابة دفع مفعّلة. لم تُحدَّد الأسعار بعد، ولن يُطلب منك أي مبلغ قبل الإعلان عنها." } },
    { "@type": "Question", name: "هل كلميرون يدعم اللغة العربية؟", acceptedAnswer: { "@type": "Answer", text: "كلميرون مبني بالعربية أولاً. قد تحتوي الردود على أخطاء في الأرقام أو السياق المحلي، فتحقق منها قبل الاعتماد عليها." } },
  ],
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <PageClient />
    </>
  );
}
