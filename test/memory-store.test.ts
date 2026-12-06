/**
 * ذاكرة المستخدم: مصدر مع كل حقيقة، وحفظ في وثيقة، وحذف بيده.
 *
 * هذه الاختبارات تفشل على الكود القديم: كان الملف في الذاكرة فقط (يضيع مع كل
 * بدء بارد)، وكان التوأم يحفظ «حقائق» مستخرجة من نص المحادثة بلا كلمة المستخدم
 * ولا وقتها، فلا يمكن عرضها ولا حذفها.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  deleteAllMemory,
  deleteMemoryItem,
  getFounderProfile,
  loadFounderProfile,
  mergeFounderProfile,
  renderProfileContext,
  setMemoryStore,
  _resetFounderProfileStore,
  type FounderProfile,
  type MemoryStore,
} from '@/src/ai/memory/founder-profile';
import { observe } from '@/src/lib/memory/shared-memory';

interface Fake extends MemoryStore {
  docs: Map<string, FounderProfile>;
  writes: number;
  removes: number;
}

function fakeStore(): Fake {
  const docs = new Map<string, FounderProfile>();
  const fake: Fake = {
    docs,
    writes: 0,
    removes: 0,
    async read(userId) {
      return docs.get(userId) ?? null;
    },
    async write(userId, profile) {
      fake.writes += 1;
      docs.set(userId, profile);
    },
    async remove(userId) {
      fake.removes += 1;
      docs.delete(userId);
    },
  };
  return fake;
}

const tick = () => new Promise((r) => setTimeout(r, 10));

beforeEach(() => {
  _resetFounderProfileStore();
  setMemoryStore(null);
});

describe('ذاكرة المستخدم', () => {
  it('كل حقيقة محفوظة تحمل معرّفاً وكلام المستخدم ووقته ومصدره', async () => {
    const store = fakeStore();
    setMemoryStore(store);
    const said = 'أنا عندي شركة صيانة أجهزة منزلية في القاهرة';
    mergeFounderProfile(
      'u1',
      { industry: 'صيانة أجهزة منزلية', location: 'القاهرة' },
      { saidText: said, saidAt: 1796588000000, source: 'whatsapp', messageId: 'msg-1' },
    );
    await tick();

    const profile = getFounderProfile('u1');
    const item = profile?.provenance?.[0];
    expect(item?.id).toBeTruthy();
    expect(item?.saidText).toBe(said);
    expect(item?.saidAt).toBe(1796588000000);
    expect(item?.source).toBe('whatsapp');
    expect(item?.messageId).toBe('msg-1');
    // والحفظ في الوثيقة، لا في الذاكرة فقط.
    expect(store.docs.has('u1')).toBe(true);
  });

  it('الملف يُقرأ من الوثيقة بعد فقدان الذاكرة', async () => {
    const store = fakeStore();
    setMemoryStore(store);
    mergeFounderProfile('u2', { industry: 'تجارة إلكترونية' }, { saidText: 'أنا عندي متجر', saidAt: 1 });
    await tick();
    _resetFounderProfileStore();
    expect(getFounderProfile('u2')).toBeNull();

    const loaded = await loadFounderProfile('u2');
    expect(loaded?.industry).toBe('تجارة إلكترونية');
    expect(renderProfileContext(loaded)).toContain('قال المستخدم سابقاً');
  });

  it('حذف عنصر واحد يحذف قيمته من الحقول المشتقة ويحفظ', async () => {
    const store = fakeStore();
    setMemoryStore(store);
    mergeFounderProfile(
      'u3',
      { goals: ['افتتاح فرع ثانٍ'], location: 'الجيزة' },
      { saidText: 'أنا أدير شركة وهدفي افتتاح فرع ثانٍ', saidAt: 5 },
    );
    await tick();
    const profile = getFounderProfile('u3')!;
    const goalItem = profile.provenance!.find((p) => p.value.startsWith('هدف: '))!;
    expect(goalItem).toBeTruthy();

    const removed = await deleteMemoryItem('u3', goalItem.id!);
    expect(removed).toBe(true);
    const after = getFounderProfile('u3')!;
    expect(after.goals).toEqual([]);
    expect(after.provenance!.some((p) => p.id === goalItem.id)).toBe(false);
    // الحذف كُتب في الوثيقة أيضاً.
    expect(store.docs.get('u3')?.goals).toEqual([]);
  });

  it('حذف الكل يمحو الوثيقة والذاكرة', async () => {
    const store = fakeStore();
    setMemoryStore(store);
    mergeFounderProfile('u4', { industry: 'ضيافة' }, { saidText: 'أنا عندي مطعم', saidAt: 7 });
    await tick();
    await deleteAllMemory('u4');
    expect(getFounderProfile('u4')).toBeNull();
    expect(store.docs.has('u4')).toBe(false);
    expect(store.removes).toBe(1);
  });

  it('ملف بلا مصدر لا يُعرض على الوكلاء', async () => {
    setMemoryStore(fakeStore());
    mergeFounderProfile('u5', { industry: 'تعليم' }); // بلا مصدر
    const profile = getFounderProfile('u5')!;
    expect(profile.industry).toBe('تعليم');
    expect(renderProfileContext(profile)).toBe('');
  });

  it('التوأم لا يستخرج شيئاً من سؤال افتراضي', async () => {
    setMemoryStore(fakeStore());
    const facts = await observe('u6', {
      userMessage: 'لو عندي 180 ألف جنيه، كم شهراً تكفيني في مشروع حلويات؟',
      source: 'whatsapp',
    });
    expect(facts).toEqual([]);
    expect(getFounderProfile('u6')).toBeNull();
  });
});
