/**
 * أداة تغليف موحّدة (instrumentation wrapper) لربط أي وكيل بكلٍ من:
 *   - Drift Detector (drift-detector.ts) — لقياس الانجراف عبر الزمن.
 *   - Langfuse (langfuse.ts)            — لتتبّع كل استدعاء كـ trace.
 *
 * الاستخدام داخل وكيل:
 *   return instrumentAgent('cfo_agent', async () => { ...invoke logic... });
 *
 * أي وكيل يلتفّ بهذه الدالة يبدأ فوراً بتغذية لوحة الحوكمة.
 */
import { raceWithCeiling } from '@/src/lib/llm/attempt-budget';
import { recordDriftSample } from './drift-detector';
import { logAgentGeneration } from './langfuse';
import { recordInvocation } from '@/src/ai/organization/compliance/monitor';
import { updateOKRProgress } from '@/src/lib/okr/okr-store';
import {
  loadRelevantSkills,
  extractSkillFromTask,
  saveSkill,
  updateSkillFeedback,
  formatSkillsForPrompt,
  buildAgentContextAddon,
  appendAgentMemoryTurn,
  updateAgentLearnedSummary,
  type LearnedSkill,
} from '@/src/lib/learning/loop';
import {
  getCurrentLearningContext,
  setCurrentLearnedSkills,
  clearCurrentLearnedSkills,
  markFeedbackRecorded,
  runWithBootstrapAddon,
} from '@/src/lib/learning/context';
import { getBootstrapSkillsAddon } from '@/src/lib/agent-skills/runtime-loader';

export interface InstrumentOptions {
  model?: string;
  input?: unknown;
  toolsUsed?: string[];
  trace?: unknown;
  /** اختياري: نوع الكيان الذي ينتج عن نجاح الاستدعاء (unused — KG removed) */
  userId?: string;
  findingType?: string;
  /** اختياري: ربط النتيجة بنتيجة رئيسية */
  okrUpdate?: { okrId: string; krIndex: number; delta?: number; current?: number };
  /** اختياري: نص المهمة (لاستخدامه في تلقيح الذاكرة بمهارات مُتعلَّمة) */
  task?: string;
  /** مطلوب لتفعيل دورة التعلم — يضمن العزل بين مساحات العمل. */
  workspaceId?: string;
  /** اختياري: تعطيل دورة التعلم لهذا الاستدعاء */
  disableLearning?: boolean;
  /** يتم حقنها بواسطة withLearnedSkills قبل التنفيذ */
  loadedSkills?: LearnedSkill[];
}

/**
 * يحمّل المهارات المُتعلَّمة الأنسب قبل تنفيذ الوكيل ويرجعها كنص جاهز
 * للحقن في system prompt. استخدمه قبل بناء الـ system message.
 */
export async function withLearnedSkills(
  workspaceId: string,
  agentName: string,
  task: string,
  limit = 5
): Promise<{ skills: LearnedSkill[]; promptAddon: string }> {
  if (!task || !workspaceId) return { skills: [], promptAddon: '' };
  try {
    const skills = await loadRelevantSkills(workspaceId, agentName, task, limit);
    return { skills, promptAddon: formatSkillsForPrompt(skills) };
  } catch {
    return { skills: [], promptAddon: '' };
  }
}

/**
 * Ceiling for the Firestore-backed steps that run before an agent's model call.
 * They are best-effort context: if they cannot answer in 2s the agent should run
 * without them rather than hold the turn open.
 */
const PRE_MODEL_STEP_CEILING_MS = 2_000;

export async function instrumentAgent<T>(
  agentName: string,
  exec: () => Promise<T>,
  opts: InstrumentOptions = {}
): Promise<T> {
  const start = Date.now();
  let success = true;
  let errorCode: string | undefined;
  let result: T | undefined;

  // ---- Learning loop: tenant-scoped via opts OR ambient AsyncLocalStorage ctx ----
  const ambient = getCurrentLearningContext();
  const effectiveWorkspaceId = opts.workspaceId || ambient?.workspaceId || '';
  const effectiveTask = opts.task || ambient?.task || '';
  const learningEnabled =
    !opts.disableLearning && !!effectiveWorkspaceId && !!effectiveTask;

  let preloadedSkills: LearnedSkill[] = opts.loadedSkills || [];
  let agentMemoryAddon = '';
  if (learningEnabled && !preloadedSkills.length) {
    try {
      [preloadedSkills, agentMemoryAddon] = await raceWithCeiling(
        Promise.all([
          loadRelevantSkills(effectiveWorkspaceId, agentName, effectiveTask, 5),
          buildAgentContextAddon(effectiveWorkspaceId, agentName, 10),
        ]),
        PRE_MODEL_STEP_CEILING_MS,
        `${agentName}:learning-context`,
      );
    } catch { preloadedSkills = []; agentMemoryAddon = ''; }
  } else if (learningEnabled) {
    try {
      agentMemoryAddon = await raceWithCeiling(
        buildAgentContextAddon(effectiveWorkspaceId, agentName, 10),
        PRE_MODEL_STEP_CEILING_MS,
        `${agentName}:agent-memory`,
      );
    } catch { agentMemoryAddon = ''; }
  }

  const bootstrapAddon = getBootstrapSkillsAddon(agentName);
  const learnedAddon = preloadedSkills.length
    ? formatSkillsForPrompt(preloadedSkills)
    : '';
  const combinedAddon = [bootstrapAddon, learnedAddon, agentMemoryAddon].filter(Boolean).join('\n\n');
  const combinedIds = preloadedSkills.map((s) => s.id!).filter(Boolean);

  if (learningEnabled) {
    if (combinedAddon) {
      setCurrentLearnedSkills(combinedAddon, combinedIds);
    } else {
      clearCurrentLearnedSkills();
    }
  }

  const runExec = () =>
    !learningEnabled && combinedAddon
      ? runWithBootstrapAddon(combinedAddon, combinedIds, exec)
      : exec();

  try {
    result = await runExec();
    return result;
  } catch (e: unknown) {
    success = false;
    const errObj = e as { code?: string; name?: string } | null | undefined;
    errorCode = errObj?.code || errObj?.name || 'unknown_error';
    throw e;
  } finally {
    const latencyMs = Date.now() - start;
    const responseLength = typeof result === 'string' ? result.length : JSON.stringify(result || '').length;
    void recordDriftSample({
      agent: agentName,
      toolsUsed: opts.toolsUsed || [],
      responseLength,
      latencyMs,
      success,
      errorCode,
    });
    try {
      recordInvocation(agentName, latencyMs, 0, success ? undefined : errorCode);
    } catch { /* never break call site */ }

    if (success && opts.okrUpdate) {
      void (async () => {
        try {
          const next = opts.okrUpdate!.current
            ?? (opts.okrUpdate!.delta ? undefined : undefined);
          if (typeof next === 'number') {
            await updateOKRProgress(opts.okrUpdate!.okrId, opts.okrUpdate!.krIndex, next);
          } else if (typeof opts.okrUpdate!.delta === 'number') {
            const { getOKR } = await import('@/src/lib/okr/okr-store');
            const okr = await getOKR(opts.okrUpdate!.okrId) as { keyResults?: Array<{ current?: number }> } | null;
            const cur = okr?.keyResults?.[opts.okrUpdate!.krIndex]?.current || 0;
            await updateOKRProgress(opts.okrUpdate!.okrId, opts.okrUpdate!.krIndex, cur + opts.okrUpdate!.delta);
          }
        } catch { /* swallow */ }
      })();
    }

    void logAgentGeneration({
      trace: opts.trace as Parameters<typeof logAgentGeneration>[0]['trace'],
      agent: agentName,
      model: opts.model || 'unknown',
      input: opts.input,
      output: result,
      latencyMs,
      success,
    });

    // ---- Learning loop: feedback + skill extraction (tenant-scoped) ----
    if (learningEnabled) {
      const usedIds = (preloadedSkills || []).map((s) => s.id!).filter(Boolean);
      if (usedIds.length) {
        void updateSkillFeedback(effectiveWorkspaceId, usedIds, {
          success,
          failureReason: success ? undefined : errorCode,
        }).catch(() => {});
        markFeedbackRecorded(usedIds);
      }
      if (success) {
        const taskText = effectiveTask;
        const wid = effectiveWorkspaceId;
        void (async () => {
          try {
            const outputStr =
              typeof result === 'string' ? result : JSON.stringify(result || '').slice(0, 6000);

            await Promise.allSettled([
              appendAgentMemoryTurn(wid, agentName, { role: 'user', content: taskText }),
              appendAgentMemoryTurn(wid, agentName, { role: 'assistant', content: outputStr.slice(0, 3000) }),
            ]);
            void updateAgentLearnedSummary(wid, agentName);

            const skill = await extractSkillFromTask({
              workspaceId: wid,
              agentType: agentName,
              task: taskText,
              output: outputStr,
              toolsUsed: opts.toolsUsed || [],
            });
            if (skill) await saveSkill(skill);
          } catch { /* swallow */ }
        })();
      }
    }
  }
}
