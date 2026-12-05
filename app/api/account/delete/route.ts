import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guardedRoute } from '@/src/lib/security/route-guard';
import { adminDb } from '@/src/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { deleteAccountFully } from '@/src/lib/account/delete-account';

export const runtime = 'nodejs';

/**
 * Full account deletion: wipes the user's saved data (shared executor) and then deletes
 * the Firebase Auth account itself. The account_deletions ledger entry is kept with
 * status 'completed' as a legal record, like the consent ledger and audit logs.
 * If the data wipe could not finish within its page limit, the auth account is kept so
 * the user can retry, and the ledger records status 'incomplete'.
 */
export const POST = guardedRoute(
  async ({ userId }) => {
    const { complete } = await deleteAccountFully(userId!);
    await adminDb.collection('account_deletions').doc(userId!).set({
      userId,
      requestedAt: FieldValue.serverTimestamp(),
      status: complete ? 'completed' : 'incomplete',
    });
    if (!complete) {
      return NextResponse.json(
        {
          success: false,
          complete: false,
          message: 'حُذف جزء من بياناتك وبقي حساب الدخول حتى يكتمل الحذف. أعد الطلب لإتمامه.',
        },
        { status: 500 },
      );
    }
    return NextResponse.json({
      success: true,
      complete: true,
      message: 'حُذف حسابك وبياناتك نهائيًا. سجل الموافقات وسجلات الأمان والسجلات المالية تُحفظ كسجلات قانونية.',
    });
  },
  {
    requireAuth: true,
    schema: z.object({ confirm: z.literal(true) }),
    audit: { action: 'delete', resource: 'account' },
    rateLimit: { limit: 3, windowMs: 3600_000 },
  }
);
