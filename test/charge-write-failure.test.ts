/**
 * المحفظة لا تُقرأ: لا جواب، ورسالة مفهومة، وسطر في السجل.
 *
 * السؤال الذي وُلد منه الملف (2026-12-07): ماذا يحدث حين لا نستطيع كتابة
 * الخصم؟ كان الجواب أن الطلب يفشل بخطأ 500 بلا اسم، فلا يعرف المستخدم أنه
 * لم يُخصم منه شيء ولا نعرف نحن كم مرة حدث. الرفض بقي كما هو (لا نخدم جواباً
 * على حساب مجهول)، لكنه صار 503 باسم `billing_unavailable` ورسالة تقول إن
 * الرصيد لم يُمسّ، وسطر `chat_charge_failed` يحمل السبب.
 *
 * القرار الذي ليس لنا: هل نخدم الجواب ونُدين الرصيد لتُسوّى لاحقاً؟ مكتوب في
 * NEEDS_HUMAN. حتى يُجاب، هذا الملف يثبّت أن الافتراضي رفض صريح لا جواب مجاني.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const route = readFileSync('app/api/chat/route.ts', 'utf8');

function chargeBlock(): string {
  const i = route.indexOf('chat_charge_failed');
  expect(i, 'the charge failure must be logged').toBeGreaterThan(-1);
  return route.slice(Math.max(0, i - 1200), i + 900);
}

describe('charge write failure', () => {
  it('wraps the charge in a try, so a throw cannot escape as a bare 500', () => {
    expect(route).toContain('creditResult = await creditManager.consumeCredits(');
    // الشكل القديم: نداء غير محمي. وجوده يعني أن الخطأ يخرج من المسار كله.
    expect(route).not.toContain('const creditResult = await creditManager.consumeCredits(');
    const before = route.slice(0, route.indexOf('creditResult = await creditManager.consumeCredits('));
    expect(before.lastIndexOf('try {')).toBeGreaterThan(before.lastIndexOf('} catch'));
  });

  it('refuses with a named 503 and says the balance was not touched', () => {
    const block = chargeBlock();
    expect(block).toContain('billing_unavailable');
    expect(block).toContain('status: 503');
    expect(block).toContain('retryable: true');
    expect(block).toContain('return new Response');
    // الرسالة تقول للمستخدم ما يهمه: لم يُخصم منه شيء.
    expect(block).toContain('لن يُخصم منك شيء');
  });

  it('does not open a stream on the failure path', () => {
    const block = chargeBlock();
    expect(block).not.toContain('ReadableStream');
    expect(block).not.toContain('text/event-stream');
  });
});
