import { describe, it, expect, vi } from 'vitest';
import { doc, collection } from 'firebase/firestore';

/**
 * Regression test for the lazy `db` Proxy.
 *
 * The modular Firestore SDK validates its first argument with
 * `instanceof Firestore`. Exporting the lazy Proxy as `db` made every client
 * call throw `invalid-argument: Expected first argument to doc() to be a
 * CollectionReference, a DocumentReference or FirebaseFirestore`, which the app
 * swallowed in a console.error — so no `users/{uid}` doc was ever created and
 * signed-in reads/writes silently failed.
 */
describe('client Firestore instance', () => {
  it('is a real Firestore instance that modular calls accept', async () => {
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_API_KEY', 'test-api-key');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'kalmeron-two');
    vi.stubEnv('NEXT_PUBLIC_MOCK_AUTH', 'false');
    // Minimal browser surface: the cost-trimmer registers online/offline
    // listeners when it initializes, so a bare object is not enough.
    vi.stubGlobal('window', {
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    try {
      const { db } = await import('../src/lib/firebase');
      expect(() => doc(db, 'users', 'u1')).not.toThrow();
      expect(() => collection(db, 'users', 'u1', 'saved_prompts')).not.toThrow();
      expect(() => collection(db, 'users', 'u1', 'decisions')).not.toThrow();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
