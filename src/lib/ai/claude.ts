import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { getModelConfig } from "../config";
import { nextWithin, TIME_LIMITS } from "../time-limits";
import type { AIProvider, ChatMessage, Lesson, Part, StreamPart, TurnEnd } from "./types";

type Msg = Anthropic.Beta.BetaMessageParam;

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;
function getClient() {
  client ??= new Anthropic();
  return client;
}

function fallbackParams() {
  return getModelConfig().refusalFallback
    ? { betas: [FALLBACK_BETA] as Anthropic.Beta.AnthropicBeta[], fallbacks: "default" as const }
    : {};
}

/** Persona prompt then learner context: two cache breakpoints, identical across turns for a student. */
function systemBlocks([persona, learnerContext]: [string, string]): Anthropic.Beta.BetaTextBlockParam[] {
  return [
    { type: "text", text: persona, cache_control: { type: "ephemeral" } },
    { type: "text", text: learnerContext, cache_control: { type: "ephemeral" } },
  ];
}

function toBlock(part: Part): Anthropic.Beta.BetaContentBlockParam {
  switch (part.type) {
    case "text":
      return { type: "text", text: part.text };
    case "image":
      return { type: "image", source: { type: "base64", media_type: part.mediaType, data: part.data } };
    case "pdf":
      return { type: "document", source: { type: "base64", media_type: "application/pdf", data: part.data }, title: part.name };
  }
}

function toMessages(messages: ChatMessage[]): Msg[] {
  return messages.map((m): Msg => {
    if (m.role !== "user" || typeof m.content === "string") return { role: m.role, content: m.content as string };
    return { role: "user", content: m.content.map(toBlock) };
  });
}

export const claudeProvider: AIProvider = {
  async json({ role, system, messages, schema, signal }) {
    const cfg = getModelConfig()[role];
    const response = await getClient().beta.messages.parse(
      {
        model: cfg.model,
        max_tokens: cfg.maxTokens,
        output_config: { effort: cfg.effort, format: betaZodOutputFormat(schema) },
        system: systemBlocks(system),
        messages: toMessages(messages),
        ...fallbackParams(),
      },
      { signal },
    );
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
    return response.parsed_output ?? null;
  },

  startLesson({ role, system, messages, tools, signal }): Lesson {
    const cfg = getModelConfig()[role];
    // Claude's own message blocks (thinking included) are kept as they came and sent back unchanged.
    const history = toMessages(messages);
    const toolParams: Anthropic.Beta.BetaTool[] = tools.map((t) => ({
      name: t.name,
      description: t.description,
      eager_input_streaming: true,
      input_schema: t.schema as Anthropic.Beta.BetaTool.InputSchema,
    }));

    return {
      async *next(allowTools): AsyncGenerator<StreamPart, TurnEnd> {
        const stream = getClient().beta.messages.stream(
          {
            model: cfg.model,
            max_tokens: cfg.maxTokens,
            output_config: { effort: cfg.effort },
            system: systemBlocks(system),
            tools: toolParams,
            tool_choice: allowTools ? { type: "auto" } : { type: "none" },
            messages: history,
            ...fallbackParams(),
          },
          { signal },
        );
        const open = new Map<number, { id: string; json: string }>();
        const events = stream[Symbol.asyncIterator]();
        const next = () => nextWithin(events, TIME_LIMITS.silenceClaude, () => stream.abort());
        for (let item = await next(); !item.done; item = await next()) {
          const event = item.value;
          if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
            open.set(event.index, { id: event.content_block.id, json: "" });
          } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            yield { type: "text", text: event.delta.text };
          } else if (event.type === "content_block_delta" && event.delta.type === "input_json_delta") {
            const tool = open.get(event.index);
            if (!tool) continue;
            tool.json += event.delta.partial_json;
            yield { type: "tool_json", id: tool.id, json: tool.json };
          }
        }
        const message = await stream.finalMessage();
        if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") return { stop: message.stop_reason, toolUses: [] };
        const toolUses = message.content
          .filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use")
          .map((b) => ({ id: b.id, name: b.name, input: b.input as unknown }));
        if (message.stop_reason !== "tool_use" || toolUses.length === 0) return { stop: "end", toolUses: [] };
        history.push({ role: "assistant", content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
        return { stop: "tool_use", toolUses };
      },
      addToolResults(results) {
        history.push({
          role: "user",
          content: results.map((r) => ({
            type: "tool_result" as const,
            tool_use_id: r.id,
            content: r.content,
            ...(r.isError ? { is_error: true } : {}),
          })),
        });
      },
    };
  },
};
