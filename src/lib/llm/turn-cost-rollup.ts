/**
 * مجاميع التكلفة من السجل الحقيقي (`turn_costs`) بدل ذاكرة النسخة.
 *
 * سبب وجود الملف: لوحة `/admin` كانت تقرأ `COST_BY_MODEL` من ذاكرة العملية،
 * وذاكرة العملية تبدأ فارغة عند كل بداية باردة وتختلف بين النسخ، فلا رقم
 * واحد منها يمثّل تكلفة اليوم. الحقيقة مكتوبة في `turn_costs` عند تسوية كل دور.
 * هذا الملف يجمعها، ويقول من أين جاء الرقم.
 *
 * الرموز لا تُنسب لكل نموذج: الوثيقة تحمل رموز الدور كاملاً و`modelMix`
 * بالتكلفة فقط. لذلك `tokensPerModel: false`، ولا نملأ رقماً لم يُقَس.
 */
import type { TurnCostDoc } from './turn-cost';

/** صفّ نموذج واحد كما تعرضه اللوحة. */
export interface ModelRollupRow {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  calls: number;
}

export interface TurnCostRollup {
  /** 'ledger' = قرأنا turn_costs؛ 'unavailable' = تعذّر، ولا ندّعي رقماً. */
  source: 'ledger' | 'unavailable';
  sinceMs: number;
  untilMs: number;
  turns: number;
  costUsd: number;
  byModel: ModelRollupRow[];
  /** true حين بلغنا سقف القراءة، فالمجاميع حدّ أدنى لا مجموع كامل. */
  truncated: boolean;
  tokensPerModel: boolean;
  cause?: string;
}

/** بداية يوم UTC — نفس وحدة عدّاد المشروع، فيتفق الرقمان على اليوم. */
export function utcDayStartMs(at: Date = new Date()): number {
  return Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
}

type RollupDoc = Pick<TurnCostDoc, 'settledAt' | 'costUsd' | 'modelMix'>;

/**
 * يجمع الوثائق في صفوف لكل نموذج. دالة نقية، فتُختبر بلا Firestore.
 * الدور الذي لا `modelMix` له يُحسب في المجموع ولا في صفّ نموذج.
 */
export function aggregateTurnCosts(
  docs: RollupDoc[],
  opts: { sinceMs: number; untilMs: number; truncated?: boolean },
): TurnCostRollup {
  const byModel = new Map<string, ModelRollupRow>();
  let turns = 0;
  let costUsd = 0;

  for (const doc of docs) {
    const settled = Date.parse(doc.settledAt);
    if (!Number.isFinite(settled) || settled < opts.sinceMs || settled >= opts.untilMs) continue;
    turns += 1;
    costUsd += Number.isFinite(doc.costUsd) ? doc.costUsd : 0;
    for (const [model, amount] of Object.entries(doc.modelMix ?? {})) {
      if (!Number.isFinite(amount)) continue;
      const row = byModel.get(model) ?? {
        model,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        calls: 0,
      };
      // `modelMix` عدّاد استدعاءات لكل نموذج (انظر `bump` في turn-cost.ts)، وليس
      // تكلفة. جمعه في `costUsd` كان يعرض عدد الأسطر دولارات: ستة أدوار ظهرت
      // «$12.0000» على الإنتاج 2026-12-08 بينما تكلفة اليوم في السجل 0.002922.
      // لا تكلفة لكل نموذج في السجل، فلا نخترع واحدة.
      row.calls += amount;
      byModel.set(model, row);
    }
  }

  return {
    source: 'ledger',
    sinceMs: opts.sinceMs,
    untilMs: opts.untilMs,
    turns,
    costUsd,
    // الأكثر استدعاءً أولاً: costUsd للصفوف لم يبقَ مقياساً صالحاً للترتيب.
    byModel: [...byModel.values()].sort((a, b) => b.calls - a.calls || a.model.localeCompare(b.model)),
    truncated: Boolean(opts.truncated),
    tokensPerModel: false,
  };
}

/** سقف القراءة: لوحة إدارية لا تحتمل قراءة يوم كامل من آلاف الوثائق. */
export const ROLLUP_DOC_LIMIT = 5000;

export type RollupReader = (sinceIso: string, limit: number) => Promise<RollupDoc[]>;

async function firestoreReader(sinceIso: string, limit: number): Promise<RollupDoc[]> {
  const { adminDb } = await import('@/src/lib/firebase-admin');
  const snap = await adminDb
    .collection('turn_costs')
    .where('settledAt', '>=', sinceIso)
    .orderBy('settledAt', 'desc')
    .limit(limit)
    .get();
  return snap.docs.map((d) => d.data() as RollupDoc);
}

/** يقرأ السجل ويجمع. تعذّر القراءة يُعلَن، ولا يُستبدل برقم من الذاكرة. */
export async function readTurnCostRollup(opts: {
  now?: Date;
  reader?: RollupReader;
  limit?: number;
} = {}): Promise<TurnCostRollup> {
  const now = opts.now ?? new Date();
  const sinceMs = utcDayStartMs(now);
  const untilMs = sinceMs + 86_400_000;
  const limit = opts.limit ?? ROLLUP_DOC_LIMIT;
  const reader = opts.reader ?? firestoreReader;
  try {
    const docs = await reader(new Date(sinceMs).toISOString(), limit);
    return aggregateTurnCosts(docs, {
      sinceMs,
      untilMs,
      truncated: docs.length >= limit,
    });
  } catch (e) {
    return {
      source: 'unavailable',
      sinceMs,
      untilMs,
      turns: 0,
      costUsd: 0,
      byModel: [],
      truncated: false,
      tokensPerModel: false,
      cause: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
    };
  }
}
