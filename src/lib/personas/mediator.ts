import "server-only";
import { partialParse } from "@anthropic-ai/sdk/_vendor/partial-json-parser/parser";
import { aiErrorKind, getAI, isApiError } from "../ai";
import type { ChatMessage, Part, ToolSpec, TurnEnd } from "../ai/types";
import { getAIStatus } from "../config";
import type { GuideEvent } from "../events";
import { buildLearnerContext, historyToMessages, withoutPersonalDetails } from "../learner-context";
import { log } from "../log";
import { checkNotes } from "../memory";
import { type Picture, pictureFor } from "../pictures";
import { type ClassNotes, MODE_LABELS, NotesDraft, RouterDecision, type GuideRequest } from "../schemas";
import {
  countElements,
  inLanguage,
  liveBoardFromPartial,
  validateBoard,
  WHITEBOARD_TOOL_DESCRIPTION,
  WHITEBOARD_TOOL_SCHEMA,
  type Board as BoardT,
} from "../whiteboard";
import { TIME_LIMITS, within } from "../time-limits";
import { AKASH_MASTER_PROMPT, LITTLE_MASTER_NOTES_PROMPT, LITTLE_MASTER_PROMPT } from "./prompts";

const MAX_BOARD_ROUNDS = 4;

const WHITEBOARD_TOOL: ToolSpec = {
  name: "draw_on_whiteboard",
  description: WHITEBOARD_TOOL_DESCRIPTION,
  schema: WHITEBOARD_TOOL_SCHEMA,
};

function studentContent(req: GuideRequest): Part[] {
  const parts: Part[] = [];
  const notes: string[] = [];
  if (req.pdf) {
    parts.push({ type: "pdf", name: req.pdf.name, data: req.pdf.dataUrl.slice(req.pdf.dataUrl.indexOf(",") + 1), pages: req.pdf.pages });
    notes.push(`[The student uploaded a problem sheet: ${req.pdf.name}]`);
  }
  if (req.image) {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(req.image);
    if (match) {
      parts.push({ type: "image", mediaType: match[1] as "image/png" | "image/jpeg" | "image/webp", data: match[2] });
      notes.push(
        req.imageSource === "upload"
          ? "[The student uploaded a photo of a problem.]"
          : "[The student attached a drawing from their canvas.]",
      );
    }
  }
  parts.push({ type: "text", text: notes.length ? `${req.message}\n\n${notes.join("\n")}` : req.message });
  return parts;
}

function baseMessages(req: GuideRequest): ChatMessage[] {
  const msgs: ChatMessage[] = historyToMessages(req.history);
  const content = studentContent(req);
  const last = msgs[msgs.length - 1];
  if (last && last.role === "user") {
    last.content = [{ type: "text", text: last.content as string }, ...content];
  } else {
    msgs.push({ role: "user", content });
  }
  return msgs;
}

const DEFAULT_BRIEFING = (req: GuideRequest): NonNullable<RouterDecision["briefing"]> => ({
  mode: req.mode ?? "concept",
  topic: req.message.slice(0, 120),
  studentNeeds: "Little Master could not brief this one. Read the student's message carefully and respond with full care.",
  focus: "If anything sounds sensitive or distressing, put the student's wellbeing first.",
  shouldDraw: false,
});

/** Step 1: Little Master routes the message. */
async function route(req: GuideRequest, learnerContext: string, signal: AbortSignal): Promise<RouterDecision | null> {
  const messages = baseMessages(req);
  if (req.mode) {
    messages.push({ role: "system", content: `The student picked the ${MODE_LABELS[req.mode]} teaching mode.` });
  }
  const decision = await getAI().json({
    role: "little",
    system: [LITTLE_MASTER_PROMPT, learnerContext],
    messages,
    name: "router_decision",
    schema: RouterDecision,
    signal: within(TIME_LIMITS.short, signal),
  });
  if (!decision) return null;
  if (decision.route === "akash_master" && !decision.briefing) return { ...decision, briefing: DEFAULT_BRIEFING(req) };
  return decision;
}

const pictureName = (p: Picture) => (p === "graph" ? `graph element` : `figure element named "${p}"`);
const hasPicture = (board: BoardT, p: Picture) =>
  board.steps.some((s) => s.elements.some((e) => (p === "graph" ? e.type === "graph" : e.type === "figure" && e.name === p)));

function briefingText(b: NonNullable<RouterDecision["briefing"]>, picture: Picture | null): string {
  return [
    "Briefing from Little Master for this lesson:",
    `- Mode: ${MODE_LABELS[b.mode]}`,
    `- Topic: ${b.topic}`,
    `- What the student needs: ${b.studentNeeds}`,
    `- Focus: ${b.focus}`,
    `- Whiteboard: ${b.shouldDraw ? "draw the working live on the board, step by step" : "probably not needed, but draw if there is any working"}`,
    ...(picture ? [`- Start step 1 of the board with the ready-made ${pictureName(picture)}, filled in with this question's values`] : []),
  ].join("\n");
}

const REFUSED_LESSON =
  "I am sorry, beta, I can't help with that one here. If something is troubling you, please talk to someone you trust, or call Tele-MANAS on 14416 any time. It is free. Shall we pick up a different question together?";

/** Step 2: Akash Master teaches, streaming text and drawing boards (up to 4 rounds). */
async function* teach(
  req: GuideRequest,
  learnerContext: string,
  briefing: NonNullable<RouterDecision["briefing"]>,
  signal: AbortSignal,
): AsyncGenerator<GuideEvent, { text: string; boards: BoardT[] }> {
  const picture = pictureFor(req.message, briefing.topic);
  const lesson = getAI().startLesson({
    role: "akash",
    system: [AKASH_MASTER_PROMPT, learnerContext],
    messages: [...baseMessages(req), { role: "system", content: briefingText(briefing, picture) }],
    tools: [WHITEBOARD_TOOL],
    signal,
  });
  const boards: BoardT[] = [];
  let text = "";
  let retries = 0;
  let reminded = false;

  for (let round = 0; round < MAX_BOARD_ROUNDS + 1; round++) {
    const textBefore = text;
    // Live drawing: the board input streams in and is shown element by element. Counts what is on screen per board.
    const drawing = new Map<string, number>();
    let end: TurnEnd;
    try {
      const stream = lesson.next(round < MAX_BOARD_ROUNDS);
      for (;;) {
        const step = await stream.next();
        if (step.done) {
          end = step.value;
          break;
        }
        const part = step.value;
        if (part.type === "text") {
          text += part.text;
          yield { type: "akash_delta", text: part.text };
          continue;
        }
        let partial: unknown;
        try {
          partial = partialParse(part.json);
        } catch {
          continue;
        }
        const live = liveBoardFromPartial(partial);
        const count = countElements(live);
        if (live && count > (drawing.get(part.id) ?? 0)) {
          drawing.set(part.id, count);
          yield { type: "board_live", id: part.id, board: inLanguage(live, req.profile?.language) };
        }
      }
      retries = 0;
    } catch (err) {
      for (const id of drawing.keys()) yield { type: "board_discard", id };
      // Run the round again only for unparseable tool input or a dropped connection; API errors propagate.
      if (isApiError(err) || signal.aborted || retries++ >= 2) throw err;
      text = textBefore; // akash_end replaces what was streamed, so nothing stays doubled
      continue;
    }

    if (end.stop !== "tool_use") {
      // A refusal or truncation can cut a board off mid-input: never leave it up.
      for (const id of drawing.keys()) yield { type: "board_discard", id };
    }

    if (end.stop === "refusal") {
      if (!text.trim()) {
        text = REFUSED_LESSON;
        yield { type: "akash_delta", text };
      }
      break;
    }

    if (end.stop !== "tool_use") break;

    const results: { id: string; content: string; isError: boolean }[] = [];
    for (const use of end.toolUses) {
      let checked: ReturnType<typeof validateBoard> =
        use.name === WHITEBOARD_TOOL.name ? validateBoard(use.input) : { ok: false, error: `Unknown tool ${use.name}` };
      if (checked.ok && !reminded && !boards.length && picture && !hasPicture(checked.board, picture)) {
        // Once only: an exact picture is worth one redraw, but not a lesson without a board.
        reminded = true;
        checked = { ok: false, error: `Nothing was shown to the student. Draw it again with the ready-made ${pictureName(picture)} as the first element of step 1, instead of drawing it by hand.` };
      }
      if (checked.ok) {
        const board = inLanguage(checked.board, req.profile?.language);
        if (boards.some((b) => JSON.stringify(b.steps) === JSON.stringify(board.steps))) {
          if (drawing.has(use.id)) yield { type: "board_discard", id: use.id };
          results.push({ id: use.id, isError: false, content: "That board is already showing. Don't draw it again; explain it in the chat." });
          continue;
        }
        boards.push(board);
        yield { type: "board", id: use.id, board };
        results.push({
          id: use.id,
          isError: false,
          content: `Shown to the student: "${checked.board.title}" (${checked.board.steps.length} steps).${checked.dropped.length ? ` Left out, so don't refer to them: ${checked.dropped.join("; ")}.` : ""} Now explain it in the chat.`,
        });
      } else {
        log("info", "board_redrawn", { reason: checked.error.slice(0, 200) });
        if (drawing.has(use.id)) yield { type: "board_discard", id: use.id };
        results.push({ id: use.id, isError: true, content: checked.error });
      }
    }
    lesson.addToolResults(results);
    if (text && !text.endsWith("\n")) {
      text += "\n\n";
      yield { type: "akash_delta", text: "\n\n" };
    }
  }
  return { text: text.trim(), boards };
}

/** Step 3: Little Master takes class notes. */
async function takeNotes(
  req: GuideRequest,
  learnerContext: string,
  lessonText: string,
  boards: BoardT[],
  taught: string | null,
  signal: AbortSignal,
): Promise<ClassNotes | null> {
  const exchange = [
    `The student wrote (this is all the student did):\n${req.message}`,
    `Akash Master then taught:\n${lessonText}`,
    boards.length ? `Boards drawn: ${boards.map((b) => b.title).join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const draft = await getAI().json({
    role: "little",
    system: [LITTLE_MASTER_NOTES_PROMPT, learnerContext],
    messages: [{ role: "user", content: exchange }],
    name: "class_notes",
    schema: NotesDraft,
    signal: within(TIME_LIMITS.short, signal),
  });
  return draft && checkNotes(draft, req, taught);
}

/** One classroom turn: route, teach, take notes. */
export async function* runClassroomTurn(req: GuideRequest, stopped: AbortSignal): AsyncGenerator<GuideEvent> {
  const signal = within(TIME_LIMITS.turn, stopped);
  const profile = getAIStatus().testMode ? withoutPersonalDetails(req.profile) : req.profile;
  const learnerContext = buildLearnerContext(profile, req.memories);

  let decision: RouterDecision | null = null;
  try {
    decision = await route(req, learnerContext, signal);
  } catch (err) {
    if (signal.aborted) throw err;
    const kind = aiErrorKind(err);
    // With a picture attached the lesson would fail the same way, so say so at once.
    if (kind === "auth" || (kind === "unavailable" && (req.image || req.pdf))) throw err;
    log("warn", "routing_failed", { kind }, err);
  }

  if (decision?.route === "little_master") {
    yield { type: "little_master", text: decision.reply };
    return;
  }

  // Routing failed or was refused: Akash Master handles it with full care.
  const briefing = decision?.briefing ?? DEFAULT_BRIEFING(req);
  if (decision?.reply) yield { type: "little_master", text: decision.reply };
  yield { type: "handover", briefing };
  yield { type: "akash_start" };

  const gen = teach(req, learnerContext, briefing, signal);
  let lesson: { text: string; boards: BoardT[] };
  for (;;) {
    const step = await gen.next();
    if (step.done) {
      lesson = step.value;
      break;
    }
    yield step.value;
  }
  yield { type: "akash_end", text: lesson.text, boardTitles: lesson.boards.map((b) => b.title) };

  if (signal.aborted || !lesson.text) return;
  try {
    const notes = await takeNotes(req, learnerContext, lesson.text, lesson.boards, decision?.briefing?.topic ?? null, signal);
    if (notes) yield { type: "notes", notes };
  } catch (err) {
    log("warn", "notes_failed", {}, err);
  }
}
