/**
 * فوري: التوقيع، ومقارنته، وشرط الإعداد.
 *
 * هذه البوابة الوحيدة قبل منح خطة مدفوعة. قبل هذا الملف لم يكن لها اختبار،
 * وكان عنوان البيئة يعود إلى مضيف التجربة حين يغيب الإعداد — أي أن نشراً
 * "مُعدّاً" قد يوقّع على بيئة تجريبية ويمنح خطة حقيقية.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  buildCallbackSignature,
  buildPaySignature,
  fawryBaseUrl,
  fawryConfigProblem,
  FAWRY_STAGING_HOST,
  isFawryConfigured,
  signatureMatches,
} from '@/src/lib/billing/fawry/client';

const sha = (s: string) => createHash('sha256').update(s, 'utf-8').digest('hex');

const PROD_ENV = {
  NODE_ENV: 'production',
  FAWRY_MERCHANT_CODE: 'merchant-1',
  FAWRY_SECURITY_KEY: 'secret-1',
  FAWRY_BASE_URL: 'https://www.atfawry.com',
} as unknown as NodeJS.ProcessEnv;

describe('buildCallbackSignature', () => {
  it('signs the exact concatenation Fawry documents, in order', () => {
    const args = {
      fawryRefNumber: 'REF1',
      merchantRefNum: 'MR1',
      paymentAmount: 199,
      orderAmount: 199,
      orderStatus: 'PAID',
      paymentMethod: 'PAYATFAWRY',
      paymentRefrenceNumber: 'PR1',
      secureKey: 'k',
    };
    const expected = sha('REF1' + 'MR1' + '199.00' + '199.00' + 'PAID' + 'PAYATFAWRY' + 'PR1' + 'k');
    expect(buildCallbackSignature(args)).toBe(expected);
  });

  it('formats amounts to two decimals, so 199 and 199.00 sign the same', () => {
    const base = {
      fawryRefNumber: 'R',
      merchantRefNum: 'M',
      orderStatus: 'PAID',
      paymentMethod: 'CARD',
      secureKey: 'k',
    };
    expect(buildCallbackSignature({ ...base, paymentAmount: 199, orderAmount: 199 })).toBe(
      buildCallbackSignature({ ...base, paymentAmount: 199.0, orderAmount: 199.0 }),
    );
  });

  it('changes when any signed field changes', () => {
    const base = {
      fawryRefNumber: 'R',
      merchantRefNum: 'M',
      paymentAmount: 199,
      orderAmount: 199,
      orderStatus: 'PAID',
      paymentMethod: 'CARD',
      secureKey: 'k',
    };
    const a = buildCallbackSignature(base);
    expect(buildCallbackSignature({ ...base, orderAmount: 200 })).not.toBe(a);
    expect(buildCallbackSignature({ ...base, secureKey: 'other' })).not.toBe(a);
  });
});

describe('buildPaySignature', () => {
  it('signs the charge concatenation including the card fields', () => {
    const args = {
      merchantCode: 'MC',
      merchantRefNum: 'MR',
      customerProfileId: 'CP',
      paymentMethod: 'CARD' as const,
      amount: 399,
      cardNumber: '4111',
      cardExpiryYear: '30',
      cardExpiryMonth: '01',
      cvv: '123',
      secureKey: 'k',
    };
    // المبلغ يُوقَّع بمنزلتين عشريتين دائماً (client.ts: toFixed(2)).
    const expected = sha('MC' + 'MR' + 'CP' + 'CARD' + '399.00' + '4111' + '30' + '01' + '123' + 'k');
    expect(buildPaySignature(args)).toBe(expected);
  });
});

describe('signatureMatches', () => {
  it('accepts the identical signature and rejects anything else', () => {
    expect(signatureMatches('abc', 'abc')).toBe(true);
    expect(signatureMatches('abc', 'abd')).toBe(false);
    expect(signatureMatches('abc', 'abcd')).toBe(false);
    expect(signatureMatches('abc', '')).toBe(false);
    expect(signatureMatches('abc', null)).toBe(false);
    expect(signatureMatches('abc', undefined)).toBe(false);
  });
});

describe('fawryConfigProblem', () => {
  it('is null only when code, key and an explicit base URL are all present', () => {
    expect(fawryConfigProblem(PROD_ENV)).toBeNull();
  });

  it('names every missing variable instead of defaulting any of them', () => {
    const problem = fawryConfigProblem({ NODE_ENV: 'production' } as unknown as NodeJS.ProcessEnv);
    expect(problem).toContain('FAWRY_MERCHANT_CODE');
    expect(problem).toContain('FAWRY_SECURITY_KEY');
    expect(problem).toContain('FAWRY_BASE_URL');
  });

  it('refuses the staging host in production', () => {
    const problem = fawryConfigProblem({
      ...PROD_ENV,
      FAWRY_BASE_URL: `https://atfawry.${FAWRY_STAGING_HOST}`,
    } as unknown as NodeJS.ProcessEnv);
    expect(problem).toContain('staging');
  });

  it('allows the staging host outside production, so the sandbox stays usable', () => {
    expect(
      fawryConfigProblem({
        ...PROD_ENV,
        NODE_ENV: 'development',
        FAWRY_BASE_URL: `https://atfawry.${FAWRY_STAGING_HOST}`,
      } as unknown as NodeJS.ProcessEnv),
    ).toBeNull();
  });

  it('is not "configured" when only the code and key are set', () => {
    expect(
      isFawryConfigured({
        NODE_ENV: 'production',
        FAWRY_MERCHANT_CODE: 'm',
        FAWRY_SECURITY_KEY: 's',
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(false);
  });
});

describe('fawryBaseUrl', () => {
  it('returns null rather than a default host, and trims a trailing slash', () => {
    expect(fawryBaseUrl({} as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(fawryBaseUrl({ FAWRY_BASE_URL: '  ' } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(
      fawryBaseUrl({ FAWRY_BASE_URL: 'https://www.atfawry.com/' } as unknown as NodeJS.ProcessEnv),
    ).toBe('https://www.atfawry.com');
  });
});

describe('wiring', () => {
  it('the client has no staging fallback left in its config', () => {
    const client = readFileSync('src/lib/billing/fawry/client.ts', 'utf8');
    expect(client).not.toContain("?? 'https://atfawry.fawrystaging.com'");
    expect(client).toContain('timingSafeEqual');
  });

  it('the webhook compares with signatureMatches and refuses a broken config', () => {
    const webhook = readFileSync('app/api/billing/fawry/webhook/route.ts', 'utf8');
    expect(webhook).toContain('signatureMatches(expected, payload.messageSignature)');
    expect(webhook).not.toContain('expected !== payload.messageSignature');
    expect(webhook).toContain('fawryConfigProblem()');
  });
});
