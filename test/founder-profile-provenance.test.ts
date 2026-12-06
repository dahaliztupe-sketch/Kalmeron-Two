/**
 * قاعدة: سؤال افتراضي لا يصبح حقيقة عن المستخدم.
 *
 * هذه الاختبارات تفشل على الكود القديم: كان أي نص فيه "عندي" أو "مشروعي"
 * يُرسل إلى نموذج الاستخراج ويُحفظ في ملف المؤسس، ثم يُحقن في دور كل وكيل
 * كأنه واقعة. النتيجة كانت هوية مخترعة تتناقض داخل مستند واحد.
 */
import { describe, it, expect } from 'vitest';
import {
  isExplicitSelfStatement,
  mergeFounderProfile,
  renderProfileContext,
  getFounderProfile,
} from '@/src/ai/memory/founder-profile';

describe('استخراج حقائق المستخدم: افتراضي لا يصبح حقيقة', () => {
  it('سؤال مالي افتراضي لا يُعد تصريحاً عن النفس', () => {
    const q = 'عندي 180 ألف جنيه في البنك وأصرف 45 ألف شهرياً. كم شهراً تكفيني؟';
    expect(isExplicitSelfStatement(q)).toBe(false);
  });

  it('مشروع داخل سؤال لا يُعد تصريحاً عن النفس', () => {
    expect(
      isExplicitSelfStatement('كيف أبني خطة تسويق لمشروع حلويات منزلي في الإسكندرية؟'),
    ).toBe(false);
    expect(
      isExplicitSelfStatement('ما أفضل قنوات التسويق لخدمة اشتراك نظافة سيارات في القاهرة الجديدة؟'),
    ).toBe(false);
  });

  it('تصريح صريح عن النفس يُقبل', () => {
    expect(isExplicitSelfStatement('أنا عندي شركة صيانة أجهزة منزلية في القاهرة')).toBe(true);
  });

  it('ما يُحفظ يحمل كلام المستخدم ووقته، ويُعرض كقول لا كواقعة', () => {
    const userId = `prov-${process.pid}-${Math.random().toString(36).slice(2)}`;
    const said = 'أنا عندي شركة صيانة أجهزة منزلية في القاهرة';
    const at = 1796588000000;
    mergeFounderProfile(
      userId,
      { industry: 'صيانة أجهزة منزلية', location: 'القاهرة' },
      { saidText: said, saidAt: at },
    );

    const profile = getFounderProfile(userId);
    expect(profile?.provenance?.length).toBeGreaterThan(0);
    expect(profile?.provenance?.[0]).toMatchObject({ saidText: said, saidAt: at });

    const rendered = renderProfileContext(profile);
    expect(rendered).toContain('قال المستخدم سابقاً');
    expect(rendered).toContain(said.slice(0, 20));
    // ولا يُعرض الحقل مجرداً كواقعة.
    expect(rendered).not.toContain('الموقع: القاهرة\n');
  });

  it('ملف بلا مصادر لا يُحقن في دور الوكيل', () => {
    expect(renderProfileContext(null)).toBe('');
    expect(
      renderProfileContext({
        userId: 'x',
        goals: ['هدف قديم'],
        painPoints: [],
        preferences: [],
        notes: [],
        provenance: [],
        updatedAt: Date.now(),
        messageCount: 1,
      }),
    ).toBe('');
  });
});
