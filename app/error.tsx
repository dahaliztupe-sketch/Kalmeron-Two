'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import * as Sentry from '@sentry/nextjs';
import { reportClientError } from '@/src/lib/report-client-error';

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
    reportClientError(error, 'boundary:app-error', { digest: error.digest });
  }, [error]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-lg w-full rounded-2xl border border-rose-500/20 bg-rose-950/20 p-6 text-center">
        <h1 className="text-xl font-bold text-rose-200 mb-2">حدث خطأ غير متوقّع</h1>
        <p className="text-sm text-rose-300/80 mb-4">
          نأسف على الإزعاج. تمّ تسجيل المشكلة تلقائياً وسنعالجها.
        </p>
        {error?.digest && (
          <p className="text-[11px] text-rose-300/60 mb-4 font-mono">
            رمز التتبّع: {error.digest}
          </p>
        )}
        <div className="flex gap-3 justify-center">
          <button
            onClick={() => reset()}
            className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium transition"
          >
            حاول مرّة أخرى
          </button>
          <Link
            href="/"
            className="px-4 py-2 rounded-lg border border-white/10 hover:bg-white/5 text-white text-sm font-medium transition"
          >
            العودة للرئيسيّة
          </Link>
        </div>
      </div>
    </div>
  );
}
