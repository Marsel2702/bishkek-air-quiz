export type AiProvider = "gemini" | "openrouter";

export interface AiModelOption {
  id: string;
  label: string;
  provider: AiProvider;
  free?: boolean;
}

export const DEFAULT_AI_MODEL = "gemini-4-hydrogen";

export const AI_MODEL_OPTIONS: readonly AiModelOption[] = [
  {
    id: "gemini-4-hydrogen",
    label: "gemini-4-hydrogen (Баланс)",
    provider: "gemini",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "gemini-3.5-flash-lite (Быстрый)",
    provider: "gemini",
  },
  {
    id: "openrouter/free",
    label: "OpenRouter: Авто-роутер (Free)",
    provider: "openrouter",
    free: true,
  },
  {
    id: "google/gemma-4-31b-it:free",
    label: "OpenRouter: Gemma 4 31B (Free)",
    provider: "openrouter",
    free: true,
  },
  {
    id: "nvidia/nemotron-3-ultra-550b-a55b:free",
    label: "OpenRouter: Nemotron 3 Ultra 550B (Free)",
    provider: "openrouter",
    free: true,
  },
  {
    id: "nvidia/nemotron-3.5-super-vl:free",
    label: "OpenRouter: Nemotron 3.5 Super (Free)",
    provider: "openrouter",
    free: true,
  },
] as const;

export const AI_MODEL_IDS = AI_MODEL_OPTIONS.map((m) => m.id) as [string, ...string[]];

export const ALLOWED_AI_MODELS = new Set<string>(AI_MODEL_IDS);

export function isOpenRouterModel(model: string): boolean {
  return model === "openrouter/free" || model.endsWith(":free");
}

export function normalizeAiModel(model: string | null | undefined): string {
  const clean = String(model || "").trim();
  return ALLOWED_AI_MODELS.has(clean) ? clean : DEFAULT_AI_MODEL;
}
