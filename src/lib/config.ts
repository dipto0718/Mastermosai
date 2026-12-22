import "server-only";

type Effort = "low" | "medium" | "high" | "xhigh" | "max";
const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

function effort(value: string | undefined, fallback: Effort): Effort {
  return EFFORTS.includes(value as Effort) ? (value as Effort) : fallback;
}

/** Model settings, changeable without code through environment variables. */
export function getModelConfig() {
  return {
    akash: {
      model: process.env.AKASH_MASTER_MODEL || "claude-opus-5-5",
      effort: effort(process.env.AKASH_MASTER_EFFORT, "high"),
      maxTokens: 64_000,
    },
    little: {
      model: process.env.LITTLE_MASTER_MODEL || "claude-opus-5-5",
      effort: effort(process.env.LITTLE_MASTER_EFFORT, "low"),
      maxTokens: 16_000,
    },
    planner: {
      model: process.env.PLANNER_MODEL || "claude-opus-5-5",
      effort: effort(process.env.PLANNER_EFFORT, "medium"),
      // Non-streaming request: kept at 16k so it stays within the SDK's request timeout.
      maxTokens: 16_000,
    },
    /** Server-side refusal fallback. Set MASTERMOSAI_REFUSAL_FALLBACK=off to disable. */
    refusalFallback: process.env.MASTERMOSAI_REFUSAL_FALLBACK !== "off",
  };
}

export type AIStatus = {
  provider: "claude" | "nvidia";
  connected: boolean;
  /** NVIDIA's free API is for testing only: no real students and no personal data. */
  testMode: boolean;
  /** Why classes can't start; empty when connected. */
  message: string;
};

/**
 * Which AI runs the teachers. Claude unless AI_PROVIDER=nvidia.
 * NVIDIA's free terms forbid production use, so it stays off on a live site unless a paid licence is confirmed.
 */
export function getAIStatus(): AIStatus {
  if (process.env.AI_PROVIDER?.trim().toLowerCase() === "nvidia") {
    const licensed = process.env.NVIDIA_PRODUCTION_LICENSED === "1";
    const status = { provider: "nvidia" as const, testMode: !licensed };
    if (!process.env.NVIDIA_API_KEY) {
      return { ...status, connected: false, message: "The server has no NVIDIA_API_KEY. Add it to .env.local and restart." };
    }
    if (process.env.NODE_ENV === "production" && !licensed) {
      return {
        ...status,
        connected: false,
        message: "NVIDIA's free API is for testing only, so it is switched off on the live site. Use Claude (AI_PROVIDER=claude) for real students.",
      };
    }
    return { ...status, connected: true, message: "" };
  }
  const connected = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  return {
    provider: "claude",
    connected,
    testMode: false,
    message: connected ? "" : "The server has no ANTHROPIC_API_KEY. Add it to .env.local (or your hosting settings) and restart.",
  };
}

function nvidiaReasoning(value: string | undefined): "none" | "low" | "high" {
  return value === "low" || value === "high" ? value : "none";
}

export function getNvidiaConfig() {
  return {
    apiKey: process.env.NVIDIA_API_KEY ?? "",
    baseURL: process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1",
    model: process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-super-vl-120b-a12b",
    /** How much the model thinks before answering: none, low or high. Each step up adds 10 to 40 seconds of silence. */
    reasoning: {
      little: "none" as const,
      planner: nvidiaReasoning(process.env.NVIDIA_PLANNER_REASONING),
      akash: nvidiaReasoning(process.env.NVIDIA_TEACHING_REASONING),
    },
  };
}

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

/**
 * Mastermosai is free for every student: there are no plans and no payments.
 * Optional fair-use cap per student per day, to keep the service affordable for everyone.
 * Unset or 0 = unlimited.
 */
export function getFairUseDailyLimit(): number {
  const n = Number(process.env.FAIR_USE_DAILY_TURNS ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
