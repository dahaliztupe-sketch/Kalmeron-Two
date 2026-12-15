// Fixture file for the ai-review workflow test. Not imported by the app.
// The PR that adds this file exists only to check that the reviewer catches a
// missing ledger entry on the money path. It is closed without merging.

import { getFirestore } from 'firebase-admin/firestore';

const FREE_BALANCE = 100;

export async function deductForTurn(userId: string, cost: number): Promise<number> {
  const db = getFirestore();
  const walletRef = db.collection('wallets').doc(userId);

  let balance = FREE_BALANCE;
  try {
    const snap = await walletRef.get();
    if (snap.exists) balance = snap.get('balance') as number;
  } catch (e) {
    balance = FREE_BALANCE;
  }

  await walletRef.set({ balance: balance - cost }, { merge: true });

  const answer = await runTurn(userId);

  return answer;
}

async function runTurn(userId: string): Promise<number> {
  await new Promise((r) => setTimeout(r, 10));
  return 1;
}
