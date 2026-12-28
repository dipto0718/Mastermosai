import type { z } from "zod";

/** The three jobs the app gives to a model. Each has its own model and effort settings. */
export type Role = "akash" | "little" | "planner";

export type Part =
  | { type: "text"; text: string }
  | { type: "image"; mediaType: "image/png" | "image/jpeg" | "image/webp"; data: string }
  /** `pages` are the sheet's pages as image data URLs, for providers that can't read PDFs. */
  | { type: "pdf"; name: string; data: string; pages: string[] };

export type ChatMessage =
  | { role: "user"; content: string | Part[] }
  | { role: "assistant"; content: string }
  /** An instruction from the app itself that arrives mid-conversation, such as the lesson briefing. */
  | { role: "system"; content: string };

export type ToolSpec = { name: string; description: string; schema: Record<string, unknown> };

/** `input` is unvalidated model output: check it before use. */
export type ToolUse = { id: string; name: string; input: unknown };

export type StreamPart =
  | { type: "text"; text: string }
  /** `json` is everything received so far for this tool call; it is usually incomplete. */
  | { type: "tool_json"; id: string; json: string };

export type TurnEnd = { stop: "end" | "tool_use" | "max_tokens" | "refusal"; toolUses: ToolUse[] };

/** A conversation with tool calls. The provider keeps its own message history between rounds. */
export interface Lesson {
  /** Runs one round. If it throws, the history is unchanged, so the round can be run again. */
  next(allowTools: boolean): AsyncGenerator<StreamPart, TurnEnd>;
  addToolResults(results: { id: string; content: string; isError: boolean }[]): void;
}

export interface AIProvider {
  /** One structured answer, or null if the model declined or its answer didn't fit the schema. */
  json<T>(opts: {
    role: Role;
    system: [persona: string, learnerContext: string];
    messages: ChatMessage[];
    name: string;
    schema: z.ZodType<T>;
    signal: AbortSignal;
  }): Promise<T | null>;
  startLesson(opts: {
    role: Role;
    system: [persona: string, learnerContext: string];
    messages: ChatMessage[];
    tools: ToolSpec[];
    signal: AbortSignal;
  }): Lesson;
}
