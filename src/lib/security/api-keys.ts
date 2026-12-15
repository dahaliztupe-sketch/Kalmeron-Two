/**
 * API keys (Personal Access Tokens) — scoped, hashed, revocable.
 * Raw key format:  kal_live_<24-char-random>
 * Stored as SHA-256 hash; raw key is shown to the user only once on creation.
 */
import crypto from 'crypto';
import { adminDb } from '@/src/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

const COL = 'api_keys';
const PREFIX = 'kal_live_';

export interface ApiKeyRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  hash: string;
  prefix: string;
  scopes: string[];
  lastUsedAt?: FirebaseFirestore.Timestamp | null;
  createdAt?: FirebaseFirestore.Timestamp;
  revokedAt?: FirebaseFirestore.Timestamp | null;
}

/**
 * Derive a non-reversible fingerprint of an API key.
 *
 * API keys are high-entropy random tokens (24 chars from 18 random bytes), but
 * we still use a slow KDF (scrypt) over the raw key + a server-side pepper so
 * that even if the database is exfiltrated, an attacker cannot brute-force the
 * stored fingerprints. The pepper is read from `API_KEY_HASH_PEPPER`; if
 * absent, we derive a deterministic fallback from the Firebase Admin private
 * key so existing deployments keep working without a manual migration.
 *
 * scrypt parameters chosen to keep verification under ~50ms while still being
 * orders of magnitude more expensive than a plain hash.
 */
const SCRYPT_KEYLEN = 32;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function getPepper(): Buffer {
  const explicit = process.env.API_KEY_HASH_PEPPER;
  if (explicit && explicit.length >= 16) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  const fallback =
    process.env.FIREBASE_ADMIN_PRIVATE_KEY || process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  if (!fallback) {
    // لا مفتاح صريح ولا مفتاح إدارة: الببر الثابت في الكود معروف لأي قارئ
    // للمستودع، فبصمة المفتاح تصير قابلة للتخمين من نسخة مسروقة من القاعدة.
    // الفشل هنا يمنع إنشاء المفاتيح والتحقق منها بدل أن يبنيها على سرّ منشور.
    throw new Error(
      'API_KEY_HASH_PEPPER is not set and no Firebase Admin credential is available to derive it from',
    );
  }
  return crypto.createHash('sha256').update(fallback).digest();
}

function hashKey(s: string): string {
  const derived = crypto.scryptSync(s, getPepper(), SCRYPT_KEYLEN, SCRYPT_OPTS);
  return derived.toString('hex');
}

export function generateKey(): { raw: string; prefix: string; hash: string } {
  const rand = crypto.randomBytes(18).toString('base64url').slice(0, 24);
  const raw = `${PREFIX}${rand}`;
  return { raw, prefix: raw.slice(0, 12), hash: hashKey(raw) };
}

export async function createApiKey(args: {
  ownerId: string;
  workspaceId: string;
  name: string;
  scopes: string[];
}): Promise<{ id: string; raw: string; prefix: string }> {
  const { raw, prefix, hash } = generateKey();
  const ref = await adminDb.collection(COL).add({
    ownerId: args.ownerId,
    workspaceId: args.workspaceId,
    name: args.name,
    scopes: args.scopes,
    hash,
    prefix,
    createdAt: FieldValue.serverTimestamp(),
    revokedAt: null,
    lastUsedAt: null,
  });
  return { id: ref.id, raw, prefix };
}

export async function listApiKeys(workspaceId: string, ownerId: string) {
  const snap = await adminDb
    .collection(COL)
    .where('workspaceId', '==', workspaceId)
    .where('ownerId', '==', ownerId)
    .get();
  return snap.docs.map((d) => {
    const data = d.data() as Partial<ApiKeyRecord>;
    return {
      id: d.id,
      name: data.name ?? '',
      prefix: data.prefix ?? '',
      scopes: data.scopes ?? [],
      createdAt: data.createdAt?.toMillis?.() ?? null,
      lastUsedAt: data.lastUsedAt?.toMillis?.() ?? null,
      revoked: !!data.revokedAt,
    };
  });
}

export async function revokeApiKey(id: string, ownerId: string): Promise<boolean> {
  const ref = adminDb.collection(COL).doc(id);
  const doc = await ref.get();
  if (!doc.exists) return false;
  const data = doc.data() as Partial<ApiKeyRecord> | undefined;
  if (!data || data.ownerId !== ownerId) return false;
  await ref.update({ revokedAt: FieldValue.serverTimestamp() });
  return true;
}

/**
 * هل صاحب المفتاح ما زال عضواً نشطاً في ورشة المفتاح؟
 *
 * `true` عضو، `false` لم يعد كذلك، `null` تعذّرت القراءة. الفرق مهم: `false`
 * يُلغي المفتاح، و`null` يرفض الطلب الحالي فقط ولا يلغي شيئاً - تعثّر قراءة
 * عابر لا يجوز أن يحرق مفاتيح صحيحة.
 */
async function memberStillActive(workspaceId: string, ownerId: string): Promise<boolean | null> {
  try {
    const doc = await adminDb.collection('workspace_members').doc(`${workspaceId}_${ownerId}`).get();
    if (doc.exists) return true;
    // سجل المالك قد يكون على وثيقة الورشة نفسها.
    const ws = await adminDb.collection('workspaces').doc(workspaceId).get();
    const owner = ws.exists ? (ws.data() as { ownerId?: string } | undefined)?.ownerId : undefined;
    return owner === ownerId;
  } catch {
    return null;
  }
}

/**
 * إلغاء كل مفاتيح عضو في ورشة واحدة. يُستدعى عند إزالة العضو، وعند اكتشاف
 * مفتاح صاحبه لم يعد عضواً.
 */
export async function revokeApiKeysForMember(workspaceId: string, ownerId: string): Promise<number> {
  const snap = await adminDb
    .collection(COL)
    .where('workspaceId', '==', workspaceId)
    .where('ownerId', '==', ownerId)
    .get();
  const live = snap.docs.filter((d: { data: () => Partial<ApiKeyRecord> }) => !d.data().revokedAt);
  await Promise.all(
    live.map((d: { ref: { update: (v: unknown) => Promise<unknown> } }) =>
      d.ref.update({ revokedAt: FieldValue.serverTimestamp() }),
    ),
  );
  return live.length;
}

export async function verifyApiKey(raw: string): Promise<{
  ok: boolean;
  ownerId?: string;
  workspaceId?: string;
  scopes?: string[];
  id?: string;
}> {
  if (!raw || !raw.startsWith(PREFIX)) return { ok: false };
  const hash = hashKey(raw);
  const snap = await adminDb.collection(COL).where('hash', '==', hash).limit(1).get();
  if (snap.empty) return { ok: false };
  const doc = snap.docs[0];
  if (!doc) return { ok: false };
  const data = doc.data() as Partial<ApiKeyRecord> | undefined;
  if (!data || data.revokedAt) return { ok: false };

  // مفتاح عضو أُزيل من الورشة ليس مفتاحاً: الإزالة تُلغي المفاتيح وقت حدوثها،
  // وهذا الفحص يمسك ما أفلت منها (إزالة تمت بأداة أخرى أو وثيقة قديمة).
  if (data.workspaceId) {
    const active = await memberStillActive(data.workspaceId, data.ownerId ?? '');
    if (active === false) {
      await doc.ref.update({ revokedAt: FieldValue.serverTimestamp() }).catch(() => {});
      return { ok: false };
    }
    // قراءة فشلت: لا نلغي المفتاح ولا نمرّره في هذه المحاولة.
    if (active === null) return { ok: false };
  }

  // fire-and-forget touch
  doc.ref.update({ lastUsedAt: FieldValue.serverTimestamp() }).catch(() => {});
  return {
    ok: true,
    ownerId: data.ownerId,
    workspaceId: data.workspaceId,
    scopes: data.scopes ?? [],
    id: doc.id,
  };
}
