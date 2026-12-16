/**
 * GET /api/opportunities?industry=&stage=&limit=20
 * Returns curated funding, competition, and partnership opportunities
 * for Arab/Egyptian entrepreneurs. Reads from Firestore `opportunities`
 * collection (seeded by cron/opportunity-alerts) with fallback to built-in data.
 */
import { geminiModel } from '@/src/lib/model-ids';
import { NextRequest, NextResponse } from 'next/server';
import { withMeteredAIGuard, meteredText } from '@/src/lib/llm/metered-route';
import { adminAuth, adminDb } from '@/src/lib/firebase-admin';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { queryInt } from '@/src/lib/http/query-number';

export const runtime = 'nodejs';

/** سقف الدالة: نافذة البوابة أطول من سقف المنصّة (انظر metered-route.ts). */
export const maxDuration = 60;

async function authedUserId(req: NextRequest): Promise<string | null> {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(auth.slice(7).trim());
    return decoded.uid || null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const rl = rateLimit(req, { limit: 60, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  // Auth optional — public list, but filter by user profile if authed
  let _uid: string | null = null;
  try { _uid = await authedUserId(req); } catch { /* guest */ }

  const url = new URL(req.url);
  const industry = url.searchParams.get('industry') ?? '';
  const stage = url.searchParams.get('stage') ?? '';
  const type = url.searchParams.get('type') ?? '';
  const limit = queryInt(url.searchParams.get('limit'), { min: 1, max: 50, fallback: 20 });

  let opportunities: Array<{
    id: string;
    title: string;
    type: string;
    organizer: string;
    amount: string;
    currency: string;
    deadline: string;
    tags: string[];
    stages: string[];
    countries: string[];
    link: string;
    description: string;
  }> = [];

  // Try Firestore first
  if (adminDb?.collection) {
    try {
      let query = adminDb
        .collection('opportunities')
        .orderBy('deadline', 'asc')
        .limit(limit + 5);

      const snap = await query.get();
      if (!snap.empty) {
        snap.forEach((doc: DocumentSnapshot) => {
          const d = doc.data();
          if (!d) return;
          opportunities.push({
            id: doc.id,
            title: (d['title'] as string) ?? '',
            type: (d['type'] as string) ?? 'grant',
            organizer: (d['organizer'] as string) ?? '',
            amount: (d['amount'] as string) ?? '',
            currency: (d['currency'] as string) ?? 'USD',
            deadline: (d['deadline'] as string) ?? '',
            tags: (d['tags'] as string[]) ?? [],
            stages: (d['stages'] as string[]) ?? [],
            countries: (d['countries'] as string[]) ?? [],
            link: (d['link'] as string) ?? '',
            description: (d['description'] as string) ?? '',
          });
        });
      }
    } catch { /* fall through to seed data */ }
  }

  // Apply filters
  if (industry) {
    opportunities = opportunities.filter(o =>
      o.tags.includes(industry) || o.tags.some(t => t.includes(industry))
    );
  }
  if (stage) {
    opportunities = opportunities.filter(o => o.stages.includes(stage));
  }
  if (type) {
    opportunities = opportunities.filter(o => o.type === type);
  }

  return NextResponse.json({
    opportunities: opportunities.slice(0, limit),
    total: opportunities.length,
    filters: { industry, stage, type },
    status: opportunities.length > 0 ? "available" : "unavailable",
  });
}

export const POST = withMeteredAIGuard(
  { agent: 'Opportunities', requireAuth: true, rateLimit: { limit: 20, guestLimit: 6 } },
  async (req, ctx) => {

  const { query } = await req.json();
  if (!query?.trim()) return NextResponse.json({ error: 'الرجاء وصف شركتك' }, { status: 400 });

  try {
    const { generateText } = await import('ai');
    const { google } = await import('@/src/lib/gemini');
    const MODEL = google(geminiModel('flash'));

    const system = `أنت "رادار الفرص" في منصة كلميرون — خبير في مصادر التمويل والدعم للشركات الناشئة المصرية والعربية.

مهمتك: بناءً على وصف المستخدم، حدد أنسب 3-5 فرص تمويل أو دعم متاحة.

لكل فرصة:
- اذكر اسمها والجهة المانحة
- سبب ملاءمتها لهذه الشركة تحديداً
- المبلغ أو نوع الدعم
- الخطوة التالية المطلوبة

قواعد صارمة:
- لا تخترع أسماء برامج أو جهات أو مبالغ أو مواعيد نهائية. ليس لديك وصول للإنترنت ومعلوماتك قد تكون قديمة.
- اذكر فقط برامج معروفة لديك بثقة، وصِف المواعيد والمبالغ بشكل عام («يُعلن عنها دورياً») ما لم تكن ثابتة ومعروفة.
- إن لم تعرف فرصة محددة بثقة، قدّم أنواع الفرص المناسبة (مسرّعات، منح حكومية، مسابقات) وكيف يبحث عنها المستخدم بنفسه.
- أنهِ دائماً بجملة تذكّر المستخدم بالتحقق من موقع الجهة الرسمي قبل التقديم.

كن عملياً. ركّز على الفرص المتاحة للشركات المصرية أو العربية.`;

    const text = await meteredText(ctx, {
      model: MODEL,
      system,
      prompt: `بناءً على هذا الوصف، ما أنسب الفرص المتاحة؟\n\n${query}`,
    });

    return NextResponse.json({ result: text });
  } catch (e: unknown) {
    return NextResponse.json({ error: 'حدث خطأ أثناء البحث' }, { status: 500 });
  }
});
