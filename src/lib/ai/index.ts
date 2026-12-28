import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { getAIStatus } from "../config";
import { WentSilent } from "../time-limits";
import { claudeProvider } from "./claude";
import { nvidiaProvider } from "./nvidia";
import type { AIProvider } from "./types";

export function getAI(): AIProvider {
  return getAIStatus().provider === "nvidia" ? nvidiaProvider : claudeProvider;
}

export type AIErrorKind = "busy" | "auth" | "unavailable" | "other";

/** Sorts both providers' API errors into what the app needs to tell the student. */
export function aiErrorKind(err: unknown): AIErrorKind {
  if (err instanceof WentSilent) return "unavailable";
  const isApi = err instanceof Anthropic.APIError || err instanceof OpenAI.APIError;
  if (!isApi) return "other";
  const status = err.status ?? 0;
  if (status === 429) return "busy";
  // 404 is what NVIDIA returns when a key has no access to the chosen model.
  if (status === 401 || status === 403 || (status === 404 && err instanceof OpenAI.APIError)) return "auth";
  // No status means the service could not be reached.
  return status === 0 || status >= 500 ? "unavailable" : "other";
}

/** Errors from the API client itself (it has already retried what is worth retrying). */
export function isApiError(err: unknown): boolean {
  return err instanceof Anthropic.APIError || err instanceof OpenAI.APIError;
}
