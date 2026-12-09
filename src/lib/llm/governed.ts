/**
 * The governed way to call a model from library code.
 *
 * `src/lib/rag/*` and the daily-brief generator used to import `generateText`
 * from the provider SDK directly, so their calls never reached the gateway:
 * no `turn_costs` line, no injection/PII preflight, no timeout or retry policy.
 * They now call `governedGenerateText`, which is `safeGenerateText` with the
 * caller's context already filled in.
 *
 * ESLint refuses a direct `generateText` / `generateObject` / `streamText`
 * import from `'ai'` in a route or in `src/lib/rag` (see eslint.config.mjs), so
 * a new call site cannot quietly reintroduce the bypass.
 */
import type { GenerateObjectResult, GenerateTextResult, StreamTextResult, ToolSet } from 'ai';
import type { z } from 'zod';
import {
  safeGenerateText,
  safeGenerateObject,
  safeStreamText,
  type GatewayContext,
  type SafeGenerateObjectArgs,
  type SafeGenerateTextArgs,
} from './gateway';

export interface GovernedCallOptions {
  /** Who is billed and named in the audit line. Default `rag`. */
  agent?: string;
  /** The caller's uid, or a system principal such as `system:daily-brief`. */
  userId?: string;
  untrustedSources?: string[];
  timeoutMs?: number;
  budgetMs?: number;
}

/**
 * `generateText` through the gateway. Returns the provider result, so callers
 * keep `result.text` and friends unchanged.
 */
function contextFor(options: GovernedCallOptions): GatewayContext {
  return {
    agent: options.agent ?? 'rag',
    userId: options.userId ?? 'system:rag',
    ...(options.untrustedSources ? { untrustedSources: options.untrustedSources } : {}),
    ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.budgetMs ? { budgetMs: options.budgetMs } : {}),
  };
}

export async function governedGenerateText(
  args: Parameters<typeof safeGenerateText>[0],
  options: GovernedCallOptions = {},
): Promise<Awaited<ReturnType<typeof safeGenerateText>>['result']> {
  const ctx: GatewayContext = {
    agent: options.agent ?? 'rag',
    userId: options.userId ?? 'system:rag',
    ...(options.untrustedSources ? { untrustedSources: options.untrustedSources } : {}),
    ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.budgetMs ? { budgetMs: options.budgetMs } : {}),
  };
  const { result } = await safeGenerateText(args, ctx);
  return result;
}

/** `generateObject` through the gateway, same contract as the SDK call. */
export async function governedGenerateObject<SCHEMA extends Parameters<typeof safeGenerateObject>[0]['schema']>(
  args: Parameters<typeof safeGenerateObject<SCHEMA>>[0],
  options: GovernedCallOptions = {},
): Promise<Awaited<ReturnType<typeof safeGenerateObject<SCHEMA>>>['result']> {
  const { result } = await safeGenerateObject<SCHEMA>(args, contextFor(options));
  return result;
}

/** `streamText` through the gateway, returning the stream result unchanged. */
export async function governedStreamText(
  args: Parameters<typeof safeStreamText>[0],
  options: GovernedCallOptions = {},
): Promise<Awaited<ReturnType<typeof safeStreamText>>> {
  return safeStreamText(args, contextFor(options));
}

/**
 * A file-scoped handle on the governed calls, with its agent name already set.
 *
 * The agent roster (`src/ai/agents/*`) is one module per specialist, and every
 * one of them needs the same thing: the gateway, plus a name in `turn_costs` so
 * the spend is attributed to the agent that caused it. `governedFor('ceo')`
 * gives that file `gov.generateText(...)`, so the call site stays the shape it
 * always had and the attribution cannot be forgotten.
 */
export function governedFor(agent: string, userId?: string) {
  const options: GovernedCallOptions = { agent, ...(userId ? { userId } : {}) };
  return {
    /**
     * Same signature as `generateText`, so the call site keeps its own inference
     * (tools, schema, result type) instead of widening to `unknown`.
     */
    generateText: <TOOLS extends ToolSet = ToolSet>(
      args: SafeGenerateTextArgs<TOOLS>,
    ): Promise<GenerateTextResult<TOOLS, never, never>> =>
      governedGenerateText(args as SafeGenerateTextArgs, options) as unknown as Promise<GenerateTextResult<TOOLS, never, never>>,
    generateObject: <SCHEMA extends z.ZodType>(
      args: SafeGenerateObjectArgs<SCHEMA>,
    ): Promise<GenerateObjectResult<z.infer<SCHEMA>>> => governedGenerateObject<SCHEMA>(args, options),
    streamText: (args: SafeGenerateTextArgs): Promise<StreamTextResult<ToolSet, never, never>> => governedStreamText(args, options) as Promise<StreamTextResult<ToolSet, never, never>>,
  };
}
