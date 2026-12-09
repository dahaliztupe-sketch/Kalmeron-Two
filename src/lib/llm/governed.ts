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
import { safeGenerateText, type GatewayContext } from './gateway';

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
