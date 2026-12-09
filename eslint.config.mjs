import { defineConfig } from "eslint/config";
import next from "eslint-config-next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig([
  {
    ignores: [
      ".next/**",
      ".cache/**",
      ".local/**",
      "node_modules/**",
      "services/data-warehouse/**",
      "services/**/.venv/**",
      "services/**/__pycache__/**",
      "public/sw.js",
      "**/*.generated.{ts,tsx,js,jsx}",
      ".pythonlibs/**",
      "attached_assets/**",
    ],
  },
  {
    extends: [...next],
    // Pin React version so eslint-plugin-react doesn't try its
    // legacy `context.getFilename()` call (removed in ESLint 10),
    // which crashes the entire lint run.
    settings: {
      react: {
        version: "19.2.5",
      },
    },
    // Note: eslint-config-next already bundles react-hooks plugin rules
    // (including react-hooks/set-state-in-effect). We do not re-declare them
    // here — doing so previously caused ESLint to crash because the plugin
    // was not explicitly registered. Remaining lint warnings (setState in
    // effects) are pre-existing and tracked in a follow-up task (#6).
    rules: {},
  },
  {
    // A feature route, a RAG helper or an agent must not reach a model provider
    // directly.
    // The gateway is what writes `turn_costs`, applies the injection/PII
    // preflight, and owns the timeout and retry policy; a direct `generateText`
    // import is how 102 call sites bypassed all of it. Low-level adapters inside
    // src/lib/llm are the one place allowed to import the SDK, and they are not
    // matched by these globs.
    files: ["app/api/**/*.ts", "src/lib/rag/**/*.ts", "src/ai/**/*.ts", "src/agents/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "ai",
              importNames: ["generateText", "generateObject", "streamText"],
              message:
                "Call the model through src/lib/llm/gateway.ts (safeGenerateText / safeGenerateObject / safeStreamText, or the meteredText / governedGenerateText helpers) so the call is metered and screened.",
            },
          ],
        },
      ],
    },
  },
  {
    // Discourage new `as any` casts in TS source. Existing files that
    // legitimately need it (e.g. `firebase-admin.ts` with `@ts-nocheck`,
    // generated code) are exempted below.
    files: ["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    // Pragmatic exemptions. These directories interact with untyped third-party
    // surfaces (Firebase Admin generated types, test mocks) where removing
    // `any` adds no real safety.
    files: [
      "src/lib/firebase-admin.ts",
      "**/*.test.ts",
      "**/*.test.tsx",
      "test/**/*.ts",
      "e2e/**/*.ts",
    ],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
]);
