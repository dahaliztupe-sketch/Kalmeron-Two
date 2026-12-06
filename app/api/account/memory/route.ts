import { NextResponse } from 'next/server';
import { guardedRoute } from '@/src/lib/security/route-guard';
import {
  deleteAllMemory,
  deleteMemoryItem,
  loadFounderProfile,
} from '@/src/ai/memory/founder-profile';

export const runtime = 'nodejs';

/**
 * «ما أتذكره عنك»: قراءة وحذف فقط.
 *
 * لا كتابة من العميل: ما يُحفظ يأتي من كلام المستخدم عبر الاستخراج، ومصدره
 * محفوظ معه. الحذف فردي أو كامل، والفردي يحذف قيمته من الحقول المشتقة أيضاً.
 */
export const GET = guardedRoute(
  async ({ userId }) => {
    const profile = await loadFounderProfile(userId);
    const items = (profile?.provenance ?? [])
      .slice()
      .sort((a, b) => b.saidAt - a.saidAt)
      .map((p) => ({
        id: p.id ?? '',
        value: p.value,
        saidText: p.saidText,
        saidAt: new Date(p.saidAt).toISOString(),
        source: p.source ?? 'unknown',
      }));
    return NextResponse.json({ success: true, count: items.length, items });
  },
  { requireAuth: true },
);

export const DELETE = guardedRoute(
  async ({ userId, req, log }) => {
    // requireAuth يضمن وجود المستخدم، والنوع يبقى قابلاً للعدم.
    if (!userId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const params = new URL(req.url).searchParams;
    if (params.get('all') === '1') {
      await deleteAllMemory(userId);
      log.info({ msg: 'memory_delete_all', userId });
      return NextResponse.json({ success: true, deleted: 'all' });
    }
    const id = params.get('item');
    if (!id) {
      return NextResponse.json({ error: 'item_required' }, { status: 400 });
    }
    const removed = await deleteMemoryItem(userId, id);
    if (removed) {
      log.info({ msg: 'memory_delete_item', userId, itemId: id });
    }
    return NextResponse.json({ success: removed, deleted: removed ? 'item' : 'none' });
  },
  { requireAuth: true },
);
