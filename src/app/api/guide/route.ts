import { aiErrorKind } from "@/lib/ai";
import { getAIStatus, getFairUseDailyLimit } from "@/lib/config";
import { encodeEvent, type GuideEvent } from "@/lib/events";
import { runClassroomTurn } from "@/lib/personas/mediator";
import { GuideRequest, type ClassNotes } from "@/lib/schemas";
import { countTodayTurns, loadMemories, loadProfile, saveTurn } from "@/lib/supabase/store";
import { notFromThisApp } from "@/lib/guard";
import { log, requestIdOf, withRequestId } from "@/lib/log";
import { overLimit } from "@/lib/rate-limit";
import { getVerifiedUser } from "@/lib/supabase/server";
import type { Board } from "@/lib/whiteboard";

export const maxDuration = 300;

/** One classroom turn, streamed back as newline-delimited JSON events. */
export async function POST(request: Request) {
  const requestId = requestIdOf(request);
  const response = await withRequestId(requestId, () => classroomTurn(request));
  response.headers.set("X-Request-Id", requestId);
  return response;
}

async function classroomTurn(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const refused = notFromThisApp(request);
  if (refused) return refused;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const parsed = GuideRequest.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request.", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }
  const req = parsed.data;
  const ai = getAIStatus();
  if (!ai.connected) {
    return Response.json({ error: `The teachers aren't connected yet. ${ai.message}`, code: "not_connected" }, { status: 503 });
  }

  // Signed-in students: identity is verified on the server and their data comes from the database, not the client.
  const { supabase, userId } = await getVerifiedUser();
  const limited = await overLimit(request, userId);
  if (limited) return limited;
  if (supabase && userId) {
    const [profile, memories] = await Promise.all([loadProfile(supabase, userId), loadMemories(supabase, userId)]);
    req.profile = profile ?? req.profile;
    req.memories = memories;
    const limit = getFairUseDailyLimit();
    if (limit && (await countTodayTurns(supabase, userId)) >= limit) {
      return Response.json(
        { error: `You've had ${limit} classes today. Mastermosai stays free for everyone. Come back tomorrow!` },
        { status: 429 },
      );
    }
  }

  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: GuideEvent) => controller.enqueue(encoder.encode(encodeEvent(e)));
      let littleText: string | null = null;
      let akashText: string | null = null;
      const boards: Board[] = [];
      let notes: ClassNotes | null = null;
      // How long the student waited, and how it ended: the numbers to watch once the app is live.
      const elapsed = () => Math.round(performance.now() - startedAt);
      let firstReplyMs: number | undefined;
      let firstChalkMs: number | undefined;
      let outcome: "taught" | "answered" | "stopped" | "failed" = "answered";
      try {
        const turn = runClassroomTurn(req, abort.signal);
        for await (const event of turn) {
          if (event.type === "little_master" || event.type === "akash_delta") firstReplyMs ??= elapsed();
          if (event.type === "board_live" || event.type === "board") firstChalkMs ??= elapsed();
          if (event.type === "akash_end") outcome = "taught";
          if (event.type === "little_master") littleText = littleText ? `${littleText}\n${event.text}` : event.text;
          if (event.type === "board") boards.push(event.board);
          if (event.type === "akash_end") akashText = event.text;
          if (event.type === "notes") notes = event.notes;
          send(event);
        }
        if (supabase && userId) {
          try {
            const conversationId = await saveTurn(supabase, userId, {
              conversationId: req.conversationId,
              mode: req.mode,
              studentText: req.message,
              littleText,
              akashText,
              boards,
              notes,
            });
            send({ type: "saved", conversationId });
          } catch (err) {
            log("error", "save_failed", {}, err);
          }
        }
      } catch (err) {
        outcome = abort.signal.aborted ? "stopped" : "failed";
        if (!abort.signal.aborted) {
          log("error", "turn_failed", { kind: aiErrorKind(err) }, err);
          const pictures = Boolean(req.image || req.pdf) && aiErrorKind(err) === "unavailable";
          send({ type: "error", message: friendlyError(err), ...(pictures ? { code: "pictures" as const } : {}) });
        }
      } finally {
        log("info", "turn", {
          outcome: abort.signal.aborted ? "stopped" : outcome,
          totalMs: elapsed(),
          firstReplyMs,
          firstChalkMs,
          boards: boards.length,
          provider: ai.provider,
          signedIn: Boolean(userId),
          language: req.profile?.language,
          attachment: req.pdf ? "pdf" : req.image ? req.imageSource : "none",
        });
        try {
          send({ type: "done" });
          controller.close();
        } catch {
          // Client already went away.
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

function friendlyError(err: unknown): string {
  switch (aiErrorKind(err)) {
    case "busy":
      return "The classroom is very busy right now. Please try again in a minute.";
    case "auth":
      return "The teachers can't connect: the API key was rejected or has no access to this model. Please tell the Mastermosai team.";
    case "unavailable":
      return "Akash Master stepped out for a moment. Please try again.";
    default:
      return "Something went wrong in class. Please try again.";
  }
}
