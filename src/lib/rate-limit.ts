import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { log } from "./log";
import { databaseFetch } from "./time-limits";

type Rule = { key: string; limit: number; seconds: number };
type Verdict = { allowed: boolean; retryAfter: number };

const MINUTE = 60;
const DAY = 24 * 60 * 60;
/** Guests are counted by network address, which a school or a mobile network shares between many students. */
const GUESTS_PER_ADDRESS = 3;

function setting(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return process.env[name] && Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

/* ---------- counting ---------- */

const windows = new Map<string, { used: number; endsAt: number }>();

/** Counts in this server's memory. Always on; enough for one server, only a first line of defence for several. */
export function takeFromMemory({ key, limit, seconds }: Rule, cost: number, now = Date.now()): Verdict {
  if (windows.size > 10_000) for (const [k, w] of windows) if (w.endsAt <= now) windows.delete(k);
  let w = windows.get(key);
  if (!w || w.endsAt <= now) windows.set(key, (w = { used: 0, endsAt: now + seconds * 1000 }));
  w.used += cost;
  return { allowed: w.used <= limit, retryAfter: Math.max(1, Math.ceil((w.endsAt - now) / 1000)) };
}

let shared: SupabaseClient | null = null;

/** Counts in the database, shared by every server. Needs SUPABASE_SECRET_KEY; null when it isn't set up or fails. */
async function takeFromDatabase({ key, limit, seconds }: Rule, cost: number): Promise<Verdict | null> {
  const [url, secret] = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY];
  if (!url || !secret) return null;
  shared ??= createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: databaseFetch } });
  const { data, error } = await shared.rpc("take_turn", { p_key: key, p_limit: limit, p_seconds: seconds, p_cost: cost }).single<{ allowed: boolean; retry_after: number }>();
  if (error || !data) {
    // A database fault must not close the classroom; this server's own count still applies.
    log("error", "rate_limit_store_failed", {}, error);
    return null;
  }
  return { allowed: data.allowed, retryAfter: data.retry_after };
}

/* ---------- who is asking ---------- */

const salt = randomBytes(32);

/** The network address, scrambled: enough to count by, useless for finding out who it was. */
function visitor(request: Request): string {
  const h = request.headers;
  // On Vercel these are set by Vercel itself and can't be forged by the visitor.
  const address = h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  return createHmac("sha256", process.env.SUPABASE_SECRET_KEY || salt).update(address).digest("base64url").slice(0, 22);
}

/** How many questions a student may ask: a burst limit, a daily limit, and an optional limit for the whole site. */
export function rulesFor(request: Request, userId: string | null): Rule[] {
  const [who, share] = userId ? [`user:${userId}`, 1] : [`guest:${visitor(request)}`, GUESTS_PER_ADDRESS];
  const everyone = setting("RATE_LIMIT_WHOLE_SITE_PER_DAY", 0);
  return [
    { key: `minute:${who}`, limit: setting("RATE_LIMIT_PER_MINUTE", 10) * share, seconds: MINUTE },
    { key: `day:${who}`, limit: setting("RATE_LIMIT_PER_DAY", 200) * share, seconds: DAY },
    ...(everyone ? [{ key: "day:everyone", limit: everyone, seconds: DAY }] : []),
  ].filter((r) => r.limit > 0);
}

/** Null if the student may go ahead, otherwise the reply to send. A study plan costs more than a question. */
export async function overLimit(request: Request, userId: string | null, cost = 1): Promise<Response | null> {
  for (const rule of rulesFor(request, userId)) {
    const own = takeFromMemory(rule, cost);
    const verdict = own.allowed ? ((await takeFromDatabase(rule, cost)) ?? own) : own;
    if (verdict.allowed) continue;
    const kind = rule.key.split(":")[0];
    log("warn", "rate_limited", { kind, everyone: rule.key === "day:everyone", signedIn: Boolean(userId), retryAfter: verdict.retryAfter });
    const error =
      rule.key === "day:everyone"
        ? "The classroom has taught as much as it can today. It opens again tomorrow, and it stays free."
        : kind === "minute"
          ? `That's a lot of questions at once! Please wait ${verdict.retryAfter} seconds, then ask again.`
          : "You've worked hard today! You've reached today's limit, which keeps Mastermosai free for everyone. Come back tomorrow.";
    return Response.json({ error, code: "rate_limited" }, { status: 429, headers: { "Retry-After": String(verdict.retryAfter) } });
  }
  return null;
}
