import { z } from "zod";
import { aiErrorKind } from "@/lib/ai";
import { getAIStatus } from "@/lib/config";
import { generatePlan } from "@/lib/personas/planner";
import { PlanRequest } from "@/lib/schemas";
import { getVerifiedUser } from "@/lib/supabase/server";
import { loadMemories, loadPlan, loadProfile, saveDone, savePlan } from "@/lib/supabase/store";

export const maxDuration = 300;

/** The signed-in student's current plan. Guests keep theirs in the browser. */
export async function GET() {
  const { supabase, userId } = await getVerifiedUser();
  if (!supabase || !userId) return Response.json({ error: "Not signed in." }, { status: 401 });
  return Response.json({ saved: await loadPlan(supabase, userId) }, { headers: { "Cache-Control": "no-store" } });
}

/** Little Master makes a new study plan. */
export async function POST(request: Request) {
  const parsed = PlanRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request.", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const ai = getAIStatus();
  if (!ai.connected) {
    return Response.json({ error: `Little Master isn't connected yet. ${ai.message}`, code: "not_connected" }, { status: 503 });
  }
  const req = parsed.data;

  const { supabase, userId } = await getVerifiedUser();
  if (supabase && userId) {
    const [profile, memories] = await Promise.all([loadProfile(supabase, userId), loadMemories(supabase, userId)]);
    req.profile = profile ?? req.profile;
    req.memories = memories;
  }

  try {
    const plan = await generatePlan(req);
    if (!plan) return Response.json({ error: "Little Master couldn't finish that plan. Please try again, maybe with a simpler request." }, { status: 422 });
    if (supabase && userId) return Response.json({ saved: await savePlan(supabase, userId, plan) });
    return Response.json({ saved: { plan, done: [], createdAt: new Date().toISOString() } });
  } catch (err) {
    console.error("Plan generation failed", err);
    const kind = aiErrorKind(err);
    const message =
      kind === "busy"
        ? "The classroom is very busy right now. Please try again in a minute."
        : kind === "auth"
          ? "The API key was rejected or has no access to this model."
          : "Something went wrong making your plan. Please try again.";
    return Response.json({ error: message }, { status: 502 });
  }
}

/** Tick tasks off (signed-in students). */
export async function PUT(request: Request) {
  const { supabase, userId } = await getVerifiedUser();
  if (!supabase || !userId) return Response.json({ error: "Not signed in." }, { status: 401 });
  const parsed = z.object({ done: z.array(z.string().max(40)).max(200) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400 });
  await saveDone(supabase, userId, parsed.data.done);
  return Response.json({ ok: true });
}
