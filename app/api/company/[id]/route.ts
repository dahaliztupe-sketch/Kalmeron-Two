/**
 * GET    /api/company/[id]  — قراءة شركة بمعرّفها
 * PATCH  /api/company/[id]  — تحديث بيانات الشركة
 * DELETE /api/company/[id]  — حذف (soft delete) الشركة
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminAuth } from '@/src/lib/firebase-admin';
import { getCompany, updateCompany, deleteCompany } from '@/src/lib/company-builder/engine';
import type { CompanyStage } from '@/src/lib/company-builder/types';

async function authenticate(req: NextRequest): Promise<string> {
  const h = req.headers.get('authorization');
  if (!h?.startsWith('Bearer ')) throw new Error('UNAUTHORIZED');
  const decoded = await adminAuth.verifyIdToken(h.slice(7));
  return decoded.uid;
}

async function authorizeCompany(userId: string, companyId: string) {
  const company = await getCompany(companyId);
  if (!company) throw new Error('NOT_FOUND');
  if (company.ownerUid !== userId) throw new Error('FORBIDDEN');
  return company;
}

/**
 * كل حقل هنا يُكتب في وثيقة الشركة، وحدّ الوثيقة في Firestore ميجابايت واحد.
 * `logo` كان `z.string()` بلا سقف: صورة كـdata URL بحجم ميغابايت تُقبل في
 * التحقق ثم تفشل عند الكتابة بخطأ لا يقول سببه — أو تُكتب فتقترب الوثيقة من
 * حدّها وتمنع أي حقل آخر بعدها. والقوائم كانت بلا سقف عدد ولا سقف طول.
 */
const UpdateSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(500).optional(),
  stage: z.string().max(40).optional(),
  values: z.array(z.string().max(200)).max(20).optional(),
  currentOkrs: z.array(z.string().max(300)).max(20).optional(),
  brandColor: z.string().max(32).optional(),
  // نحو 150 كيلوبايت من الصورة قبل الترميز.
  logo: z.string().max(200_000).optional(),
});

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let userId: string;
  try { userId = await authenticate(req); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const company = await authorizeCompany(userId, id);
    return NextResponse.json({ company });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'error';
    if (msg === 'NOT_FOUND') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let userId: string;
  try { userId = await authenticate(req); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    await authorizeCompany(userId, id);
    const body = await req.json() as unknown;
    const parsed = UpdateSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 });
    const patch = {
      ...parsed.data,
      ...(parsed.data.stage ? { stage: parsed.data.stage as CompanyStage } : {}),
    } as unknown as Parameters<typeof updateCompany>[1];
    await updateCompany(id, patch);
    return NextResponse.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'error';
    if (msg === 'NOT_FOUND') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let userId: string;
  try { userId = await authenticate(req); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    await authorizeCompany(userId, id);
    await deleteCompany(id);
    return NextResponse.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'error';
    if (msg === 'NOT_FOUND') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
