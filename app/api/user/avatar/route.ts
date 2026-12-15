import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/src/lib/firebase-admin";
import { rateLimitAgent, rateLimitResponse } from "@/src/lib/security/rate-limit";

export const runtime = "nodejs";

/**
 * صورة الحساب تُخزَّن كـdata URL داخل وثيقة المستخدم، وحدّ الوثيقة في Firestore
 * ميجابايت واحد. بلا حدّ هنا كان أي ملف يُقرأ كاملاً في الذاكرة ثم يُرمَّز base64
 * (أي 4/3 حجمه) ثم يُكتب: ملف 2MB يفشل عند الكتابة بخطأ لا يقول سببه، وملف أكبر
 * يستهلك ذاكرة الدالة قبل ذلك. والنوع كان يُؤخذ من `file.type` كما يرسله العميل،
 * فـ`data:text/html;base64,...` يُكتب في `photoURL` ويُعرض لاحقاً.
 */
const MAX_BYTES = 512 * 1024;

/** الأنواع التي تُعرض داخل <img> ولا تحمل سكربتاً. */
const ALLOWED: Record<string, (bytes: Buffer) => boolean> = {
  "image/png": (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) =>
    b.length > 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP",
};

export async function POST(req: NextRequest) {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  const token = auth.slice(7);
  const decoded = await adminAuth.verifyIdToken(token).catch(() => null);
  if (!decoded?.uid) return NextResponse.json({ ok: false, message: "Invalid token" }, { status: 401 });

  // الرفع كتابة على وثيقة المستخدم: بلا حدّ، حلقة صغيرة تكتب بلا سقف.
  const limit = rateLimitAgent(decoded.uid, "avatar_upload", { limit: 5, windowMs: 60_000 });
  if (!limit.allowed) return rateLimitResponse(60);

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof Blob)) return NextResponse.json({ ok: false, message: "No file" }, { status: 400 });

  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { ok: false, message: `الحد الأقصى للصورة ${MAX_BYTES / 1024} كيلوبايت.` },
      { status: 413 },
    );
  }

  const declared = (file.type || "").split(";")[0].trim().toLowerCase();
  const matches = ALLOWED[declared];
  if (!matches) {
    return NextResponse.json(
      { ok: false, message: "الصيغة المدعومة: PNG أو JPEG أو WebP." },
      { status: 415 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // النوع المعلن لا يُصدَّق وحده: البايتات الأولى هي ما يقرّره.
  if (!matches(buffer)) {
    return NextResponse.json({ ok: false, message: "الملف لا يطابق صيغته المعلنة." }, { status: 415 });
  }

  const base64 = `data:${declared};base64,${buffer.toString("base64")}`;
  await adminDb
    .collection("users")
    .doc(decoded.uid)
    .set({ photoURL: base64, updatedAt: new Date().toISOString() }, { merge: true });
  return NextResponse.json({ ok: true, photoURL: base64 });
}
