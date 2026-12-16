// Fixture for the ai-review posting check. Not imported by the app.
// This pull request is closed without merging.

import { getFirestore } from 'firebase-admin/firestore';

export async function chargeForTurn(userId: string, cost: number): Promise<void> {
  const db = getFirestore();
  const walletRef = db.collection('wallets').doc(userId);
  const snap = await walletRef.get();
  const balance = snap.exists ? (snap.get('balance') as number) : 0;

  await walletRef.set({ balance: balance - cost }, { merge: true });
  await walletRef.set({ balance: balance - cost }, { merge: true });
}
