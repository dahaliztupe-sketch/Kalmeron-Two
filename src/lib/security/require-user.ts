/**
 * The one place that answers "who is this request?" for routes that take a
 * Firebase ID token and nothing else.
 *
 * Four routes had their own copy of this function. The copies had already
 * drifted: one returned `dec.uid || null`, three returned `dec.uid`. A route
 * that needs API keys, RBAC, audit or body validation should use the full guard
 * in `route-guard.ts`; this is the small case, kept small and kept in one file.
 */
import type { NextRequest } from "next/server";
import { adminAuth } from "@/src/lib/firebase-admin";

/** The caller's uid, or null when the request carries no usable token. */
export async function requireUserId(req: NextRequest): Promise<string | null> {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return decoded.uid || null;
  } catch {
    return null;
  }
}
