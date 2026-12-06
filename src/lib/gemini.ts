import { geminiModel } from '@/src/lib/model-ids';
import { withModelCeiling } from '@/src/lib/llm/guarded';
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText } from "ai";

const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.AI_INTEGRATIONS_GEMINI_API_KEY ||
    "";

const baseURL = process.env.AI_INTEGRATIONS_GEMINI_BASE_URL || undefined;

if (!apiKey && typeof window === "undefined") {
    // GEMINI_API_KEY not set — Kalmeron agents will be unavailable
}

export const google = createGoogleGenerativeAI({ apiKey, ...(baseURL ? { baseURL } : {}) });

/**
 * Kalmeron AI Model Tiers — using real Gemini model IDs.
 * Aliased so we can swap to preview models when they GA without touching call sites.
 */
// When using Replit AI Integrations (AI_INTEGRATIONS_GEMINI_BASE_URL is set),
// only these models are available: gemini-3.1-pro-preview, gemini-3-flash-preview,
// gemini-2.5-pro, gemini-2.5-flash, gemini-2.5-flash-image.
// "gemini-2.5-flash-lite" and "gemini-embedding-001" are NOT supported via the proxy.
// We default to gemini-2.5-flash for all tiers that would use unsupported models.
const _usingReplitProxy = !!process.env.AI_INTEGRATIONS_GEMINI_BASE_URL;
export const MODEL_IDS = {
    LITE: process.env.MODEL_LITE || geminiModel('flash'),
    FLASH: process.env.MODEL_FLASH || geminiModel('flash'),
    PRO: process.env.MODEL_PRO || geminiModel('pro'),
    // gemini-embedding-001 NOT supported via Replit AI proxy — use embeddings-worker sidecar
    EMBEDDING: process.env.MODEL_EMBEDDING || (_usingReplitProxy ? geminiModel('flash') : "gemini-embedding-001"),
} as const;

export const MODELS = {
    LITE: google(MODEL_IDS.LITE),
    FLASH: google(MODEL_IDS.FLASH),
    PRO: google(MODEL_IDS.PRO),
    // When using Replit proxy, embeddings go through the embeddings-worker sidecar (port 8099)
    // Only create textEmbeddingModel when not using the proxy
    EMBEDDING: _usingReplitProxy ? null : google.textEmbeddingModel(MODEL_IDS.EMBEDDING),
};

/**
 * Cost Optimization Strategy
 */
export const FLEX_CONFIG = {
    experimental_flexInference: true,
};

/**
 * Cost Optimization: Compress long text using Flash Lite before sending to reasoning models.
 */
export async function compressText(text: string): Promise<string> {
    if (text.length < 2000) return text;
  
    const { text: summary } = await withModelCeiling((abortSignal) => generateText({ abortSignal,
      model: MODELS.LITE,
      system: "أنت خبير في تلخيص النصوص. قم بتلخيص النص التالي مع الحفاظ على كافة النقاط الجوهرية والبيانات الهامة لرائد الأعمال. اجعل التلخيص مكثفاً جداً.",
      prompt: text,
    }), { agent: 'compress-text', timeoutMs: 20_000 });
  
    return summary;
  }

// ──────────────────────────────────────────────────────────────────────────
// Legacy raw GoogleGenAI client (formerly /lib/gemini.ts).
// Used by /api/ideas/analyze. Prefer the `google()` AI SDK adapter above.
// ──────────────────────────────────────────────────────────────────────────
import { GoogleGenAI } from '@google/genai';

const _legacyApiKey =
  process.env.GEMINI_API_KEY ||
  process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
  process.env.AI_INTEGRATIONS_GEMINI_API_KEY;
if (!_legacyApiKey) {
  // Missing GEMINI_API_KEY — legacy ai client will be non-functional
}
const _legacyBaseUrl = process.env.AI_INTEGRATIONS_GEMINI_BASE_URL;
export const ai = new GoogleGenAI({
  apiKey: _legacyApiKey || '',
  httpOptions: {
    // Pin v1beta explicitly: @google/genai v3 changes the Developer API
    // default from v1beta to v1, which drops some models/features this app
    // was written against. Keep v1beta so behavior is unchanged.
    apiVersion: 'v1beta',
    ...(_legacyBaseUrl ? { baseUrl: _legacyBaseUrl } : {}),
  },
});
