import "server-only";
import { jsonrepair } from "jsonrepair";
import OpenAI from "openai";
import { z } from "zod";
import { getNvidiaConfig } from "../config";
import { nextWithin, TIME_LIMITS, within } from "../time-limits";
import type { AIProvider, ChatMessage, Lesson, Part, Role, StreamPart, ToolSpec, ToolUse, TurnEnd } from "./types";

type Msg = OpenAI.Chat.Completions.ChatCompletionMessageParam;
type UserPart = OpenAI.Chat.Completions.ChatCompletionContentPart;

const PATIENCE = 7_000;
/** At NVIDIA's default of 1 the model drops foreign fragments into Bengali and Hindi words; at 0.2 it writes them cleanly. */
const TEMPERATURE = 0.2;
const MAX_TOKENS: Record<Role, number> = { little: 8_192, planner: 16_384, akash: 32_768 };

let client: { key: string; baseURL: string; api: OpenAI } | null = null;
function getClient(): OpenAI {
  const { apiKey, baseURL } = getNvidiaConfig();
  if (client?.key !== apiKey || client.baseURL !== baseURL) {
    // Two retries with back-off ride out the free tier's per-minute limit.
    client = { key: apiKey, baseURL, api: new OpenAI({ apiKey, baseURL, maxRetries: 2 }) };
  }
  return client.api;
}

/**
 * The free service sometimes leaves one request waiting far longer than the rest. If nothing has come back after
 * `patience` ms, the same request is sent once more and whichever answers first is used.
 */
export async function firstToAnswer<T>(ask: (signal: AbortSignal) => Promise<T>, patience: number, outer?: AbortSignal): Promise<T> {
  const tries: AbortController[] = [];
  const start = () => {
    const controller = new AbortController();
    tries.push(controller);
    return ask(outer ? AbortSignal.any([outer, controller.signal]) : controller.signal).then((value) => ({ value, controller }));
  };
  const first = start();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const second = new Promise<Awaited<ReturnType<typeof start>>>((resolve, reject) => {
    timer = setTimeout(() => start().then(resolve, reject), patience);
  });
  try {
    // An error before the second request goes out is final; after that, the other request may still succeed.
    const winner = await Promise.race([
      first.catch((err) => {
        if (tries.length < 2) throw err;
        return second;
      }),
      second.catch(() => first),
    ]);
    for (const t of tries) if (t !== winner.controller) t.abort();
    return winner.value;
  } finally {
    clearTimeout(timer);
  }
}

function toUserParts(part: Part): UserPart[] {
  switch (part.type) {
    case "text":
      return [{ type: "text", text: part.text }];
    case "image":
      return [{ type: "image_url", image_url: { url: `data:${part.mediaType};base64,${part.data}` } }];
    case "pdf":
      // NVIDIA's chat API takes images, not PDFs: send the sheet page by page.
      return part.pages.length
        ? part.pages.map((url) => ({ type: "image_url", image_url: { url } }))
        : [{ type: "text", text: `[The PDF "${part.name}" could not be opened. Ask the student for a photo of the problem.]` }];
  }
}

/** Open models expect a single system message at the start, so later instructions are folded into it. */
function toMessages(system: [string, string], messages: ChatMessage[]): Msg[] {
  const instructions = messages.filter((m) => m.role === "system").map((m) => m.content as string);
  const out: Msg[] = [{ role: "system", content: [...system, ...instructions].join("\n\n") }];
  for (const m of messages) {
    if (m.role === "system") continue;
    if (m.role === "assistant") out.push({ role: "assistant", content: m.content });
    else out.push({ role: "user", content: typeof m.content === "string" ? m.content : m.content.flatMap(toUserParts) });
  }
  return out;
}

/** Plain arrays of a fixed length instead of `prefixItems`, which many open-model servers don't support. */
export function simplifySchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(simplifySchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "$schema") continue;
    if (key === "prefixItems" && Array.isArray(value)) {
      out.items = simplifySchema(value[0]);
      out.minItems = value.length;
      out.maxItems = value.length;
    } else if (!(key === "items" && "prefixItems" in node)) {
      out[key] = simplifySchema(value);
    }
  }
  return out;
}

/** Open models often write LaTeX in JSON with single backslashes ("\frac"), which JSON reads as control characters. */
export function repairLatexEscapes(json: string): string {
  return json.replace(/("(latex|text)"\s*:\s*")((?:[^"\\]|\\[\s\S])*)(?=")/g, (_m, key: string, field: string, value: string) =>
    key +
    value.replace(/\\([\s\S])/g, (pair, next: string) => {
      const real = next === "\\" || next === '"' || (field === "text" && (next === "n" || next === "u"));
      return real ? pair : `\\\\${next}`;
    }),
  );
}

/** Reads the JSON object in an answer, allowing for a sentence around it and small slips such as a missing quote. */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  const json = repairLatexEscapes(text.slice(start, end + 1));
  for (const read of [() => JSON.parse(json), () => JSON.parse(jsonrepair(json))]) {
    try {
      return read();
    } catch {}
  }
  return undefined;
}

/*
 * NVIDIA sends a tool call in one piece once it is complete, so a board could not be drawn live.
 * Plain text does stream, so tools are offered in the prompt and the model writes the call as a tagged block.
 */
const OPEN = /<tool name="([\w-]+)">/;
const CLOSE = "</tool>";

function toolInstructions(tools: ToolSpec[]): string {
  return [
    "## How to use your tools",
    "Use a tool by writing one block in your reply, exactly like this, as plain text with no code fence around it:",
    `<tool name="${tools[0].name}">\n{ ...one JSON object that fits the tool's schema... }\n${CLOSE}`,
    "Stop right after the closing tag. You will be told the result, and then you continue your reply. Never mention the block or its tags to the student.",
    "The JSON must be valid. Inside the block, and only there, write every LaTeX backslash twice; in the rest of your reply write LaTeX normally, with single backslashes. In the block, for example \"\\\\frac{1}{2}\".",
    ...tools.map((t) => `### ${t.name}\n${t.description}\nJSON schema:\n${JSON.stringify(simplifySchema(t.schema))}`),
  ].join("\n\n");
}

/** How much of the end of `text` could be the beginning of `tag`, and so must be held back for now. */
function heldBack(text: string, tag: string): number {
  for (let n = Math.min(tag.length - 1, text.length); n > 0; n--) if (tag.startsWith(text.slice(-n))) return n;
  return 0;
}

/** Splits streamed text into what the student reads and the tool block the model is writing. */
export class ToolTextParser {
  private buffer = "";
  private tool: { id: string; name: string; json: string } | null = null;
  private done = false;

  push(chunk: string): StreamPart[] {
    if (this.done) return []; // anything after the closing tag waits for the next round
    this.buffer += chunk;
    const parts: StreamPart[] = [];
    if (!this.tool) {
      const open = OPEN.exec(this.buffer);
      if (!open) {
        const tagStart = this.buffer.lastIndexOf("<tool");
        const keep = tagStart >= 0 && !this.buffer.includes(">", tagStart) ? this.buffer.length - tagStart : heldBack(this.buffer, "<tool");
        const text = this.buffer.slice(0, this.buffer.length - keep);
        this.buffer = this.buffer.slice(text.length);
        return text ? [{ type: "text", text }] : [];
      }
      const before = this.buffer.slice(0, open.index);
      if (before.trim()) parts.push({ type: "text", text: before });
      this.tool = { id: crypto.randomUUID(), name: open[1], json: "" };
      this.buffer = this.buffer.slice(open.index + open[0].length);
    }
    const close = this.buffer.indexOf(CLOSE);
    if (close >= 0) this.done = true;
    const json = this.buffer.slice(0, close >= 0 ? close : this.buffer.length - heldBack(this.buffer, CLOSE));
    if (json !== this.tool.json) {
      this.tool.json = json;
      parts.push({ type: "tool_json", id: this.tool.id, json: repairLatexEscapes(json) });
    }
    return parts;
  }

  /** Call when the stream ends: returns text still held back, and the tool call if there was one. */
  finish(): { rest: string; tool: (ToolUse & { json: string }) | null } {
    if (!this.tool) return { rest: this.buffer, tool: null };
    return { rest: "", tool: { ...this.tool, input: extractJson(this.tool.json) } };
  }
}

export const nvidiaProvider: AIProvider = {
  async json({ role, system, messages, name, schema, signal }) {
    const jsonSchema = simplifySchema(z.toJSONSchema(schema)) as Record<string, unknown>;
    const history = toMessages(system, messages);
    // A second try covers the odd answer that doesn't fit the schema.
    for (let attempt = 0; attempt < 2; attempt++) {
      const ask = (once: AbortSignal) =>
        getClient().chat.completions.create(
          {
            model: getNvidiaConfig().model,
            max_tokens: MAX_TOKENS[role],
            temperature: TEMPERATURE,
            reasoning_effort: getNvidiaConfig().reasoning[role],
            stream: false,
            response_format: { type: "json_schema", json_schema: { name, strict: true, schema: jsonSchema } },
            messages: history,
          },
          { signal: once },
        );
      // A study plan is long and slow by nature; everything else should answer within seconds.
      const response = role === "planner" ? await ask(signal) : await firstToAnswer(ask, PATIENCE, signal);
      const parsed = schema.safeParse(extractJson(response.choices[0]?.message?.content ?? ""));
      if (parsed.success) return parsed.data;
    }
    return null;
  },

  startLesson({ role, system, messages, tools, signal }): Lesson {
    const history = toMessages([system[0], `${toolInstructions(tools)}\n\n${system[1]}`], messages);
    return {
      async *next(allowTools): AsyncGenerator<StreamPart, TurnEnd> {
        const open = async (once: AbortSignal) => {
          const stream = await getClient().chat.completions.create(
            {
              model: getNvidiaConfig().model,
              max_tokens: MAX_TOKENS[role],
              temperature: TEMPERATURE,
              reasoning_effort: getNvidiaConfig().reasoning[role],
              stream: true,
              stop: [CLOSE],
              messages: allowTools ? history : [...history, { role: "user", content: "[No more tools for this answer. Finish explaining in words.]" }],
            },
            { signal: once },
          );
          // Only real words count as an answer: the service can greet at once and then stall.
          const chunks = stream[Symbol.asyncIterator]();
          let first = await chunks.next();
          while (!first.done && !first.value.choices[0]?.delta.content && !first.value.choices[0]?.finish_reason) first = await chunks.next();
          return { chunks, first, stop: () => stream.controller.abort() };
        };
        // With thinking switched on, a long silence is normal.
        const quick = getNvidiaConfig().reasoning[role] === "none";
        const silence = quick ? TIME_LIMITS.silenceNvidia : TIME_LIMITS.silenceClaude;
        const { chunks, first, stop } = await firstToAnswer(open, quick ? PATIENCE : 10 * PATIENCE, within(2 * silence, signal));

        const parser = new ToolTextParser();
        let written = "";
        let finish: string | null = null;
        for (let next = first; !next.done; next = await nextWithin(chunks, silence, stop)) {
          const chunk = next.value;
          const choice = chunk.choices[0];
          if (!choice) continue;
          finish = choice.finish_reason ?? finish;
          if (!choice.delta.content) continue;
          written += choice.delta.content;
          yield* parser.push(choice.delta.content);
        }
        // The stream ended without a finish reason: the connection dropped part-way.
        if (!finish) throw new Error("NVIDIA stream ended early");
        const { rest, tool } = parser.finish();
        if (rest) yield { type: "text", text: rest };
        if (finish === "length") return { stop: "max_tokens", toolUses: [] };
        if (finish === "content_filter") return { stop: "refusal", toolUses: [] };
        if (!tool) return { stop: "end", toolUses: [] };

        history.push({ role: "assistant", content: written.includes(CLOSE) ? written.slice(0, written.indexOf(CLOSE) + CLOSE.length) : `${written}${CLOSE}` });
        return { stop: "tool_use", toolUses: [{ id: tool.id, name: tool.name, input: tool.input }] };
      },
      addToolResults(results) {
        history.push({ role: "user", content: results.map((r) => `[Tool result, not from the student] ${r.isError ? "ERROR: " : ""}${r.content}`).join("\n") });
      },
    };
  },
};
