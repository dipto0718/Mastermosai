"use client";
import { ArrowRight, CalendarCheck, Check, Flag, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AIStatusBanner, useAIStatus } from "@/components/AIStatusBanner";
import { PlannerSkeleton } from "@/components/Skeletons";
import { Logo, PersonaAvatar } from "@/components/Persona";
import { guestStore } from "@/lib/guest-store";
import type { LearnerProfile, PlanTask, SavedPlan } from "@/lib/schemas";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useIsClient } from "@/lib/use-is-client";

const KIND_STYLE: Record<PlanTask["kind"], string> = {
  learn: "bg-akash-soft text-akash",
  practice: "bg-little-soft text-little",
  revise: "bg-surface-2 text-foreground",
  test: "bg-[#fde2ea] text-[#b4245a] dark:bg-[#3a1724] dark:text-[#f6a5c0]",
  rest: "bg-[#e3f6e3] text-[#2f7a33] dark:bg-[#17301a] dark:text-[#9be39b]",
};

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDay(iso: string, today: string): string {
  if (iso === today) return "Today";
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

export default function PlannerPage() {
  return useIsClient() ? <Planner /> : <PlannerSkeleton />;
}

function Planner() {
  const [profile] = useState<LearnerProfile | null>(() => guestStore.getProfile());
  const [saved, setSaved] = useState<SavedPlan | null>(() => guestStore.getPlan());
  const [signedIn, setSignedIn] = useState(false);
  const [focus, setFocus] = useState("");
  const [days, setDays] = useState<7 | 14>(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const today = localToday();
  const aiStatus = useAIStatus();

  // Signed-in students keep their plan in their account.
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase?.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      setSignedIn(true);
      const res = await fetch("/api/plan").catch(() => null);
      if (res?.ok) {
        const body = (await res.json()) as { saved: SavedPlan | null };
        if (body.saved) setSaved(body.saved);
      }
    });
  }, []);

  async function makePlan() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ today, days, focus, profile, memories: signedIn ? [] : guestStore.getMemories() }),
      });
      const body = (await res.json().catch(() => null)) as { saved?: SavedPlan; error?: string } | null;
      if (!res.ok || !body?.saved) {
        setError(body?.error ?? "Couldn't make the plan. Please try again.");
        return;
      }
      setSaved(body.saved);
      guestStore.setPlan(body.saved);
      setEditing(false);
    } catch {
      setError("The connection dropped. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function toggle(id: string) {
    if (!saved) return;
    const done = saved.done.includes(id) ? saved.done.filter((d) => d !== id) : [...saved.done, id];
    const next = { ...saved, done };
    setSaved(next);
    guestStore.setPlan(next);
    if (signedIn) {
      void fetch("/api/plan", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done }) }).catch(() => {});
    }
  }

  const stats = useMemo(() => {
    if (!saved) return null;
    const tasks = saved.plan.days.flatMap((d) => d.tasks);
    const done = tasks.filter((t) => saved.done.includes(t.id));
    return {
      total: tasks.length,
      done: done.length,
      minutes: tasks.reduce((n, t) => n + t.minutes, 0),
      doneMinutes: done.reduce((n, t) => n + t.minutes, 0),
    };
  }, [saved]);

  const showForm = !saved || editing;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-16">
      <header className="flex items-center justify-between py-4">
        <Link href="/">
          <Logo className="text-lg" />
        </Link>
        <Link href="/classroom" className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-surface-2">
          Classroom <ArrowRight size={14} />
        </Link>
      </header>

      <AIStatusBanner status={aiStatus} />

      <h1 className="mt-4 flex items-center gap-2 text-2xl font-semibold">
        <CalendarCheck className="text-little" /> Study planner
      </h1>

      {showForm && (
        <section className="mt-6 rounded-2xl border border-border bg-surface p-5">
          <div className="flex gap-3">
            <PersonaAvatar speaker="little_master" />
            <div className="rounded-2xl rounded-tl-sm bg-little-soft px-4 py-3">
              <p className="text-xs font-semibold text-little">Little Master</p>
              <p className="mt-0.5">
                {profile
                  ? `${profile.name}, I'll plan your days around your ${profile.dailyStudyMinutes} minutes of study${profile.exam ? ` and your ${profile.exam.name}` : ""}, starting with what you find hardest.`
                  : "Tell me a little about yourself first and I can plan around your exam, your time and your weak spots."}
                {!profile && (
                  <>
                    {" "}
                    <Link href="/onboarding" className="font-medium text-little underline">
                      Set up your profile
                    </Link>
                  </>
                )}
              </p>
            </div>
          </div>
          <label className="mt-5 block text-sm">
            <span className="text-muted">Anything to focus on? (optional)</span>
            <textarea
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="e.g. Finish Class 10 Trigonometry, more practice for Chemistry numericals"
              className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2"
            />
          </label>
          <fieldset className="mt-4">
            <legend className="text-sm text-muted">Plan length</legend>
            <div className="mt-1 flex gap-2">
              {([7, 14] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={days === n}
                  onClick={() => setDays(n)}
                  className={`rounded-full border px-4 py-1.5 text-sm ${days === n ? "border-little bg-little-soft font-medium" : "border-border"}`}
                >
                  {n} days
                </button>
              ))}
            </div>
          </fieldset>
          {error && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="mt-5 flex gap-2">
            <button onClick={makePlan} disabled={busy} className="rounded-xl bg-little px-5 py-2.5 font-medium text-white disabled:opacity-60">
              {busy ? "Little Master is planning... (up to a minute)" : "Make my plan"}
            </button>
            {saved && !busy && (
              <button onClick={() => setEditing(false)} className="rounded-xl px-4 py-2.5 text-muted hover:bg-surface-2">
                Cancel
              </button>
            )}
          </div>
        </section>
      )}

      {saved && !editing && stats && (
        <>
          <section className="mt-6 rounded-2xl bg-little-soft p-5">
            <p>{saved.plan.summary}</p>
            <div className="mt-4">
              <div className="flex justify-between text-sm">
                <span>
                  {stats.done} of {stats.total} tasks done
                </span>
                <span className="text-muted">
                  {stats.doneMinutes} / {stats.minutes} min
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface" aria-hidden>
                <div className="h-full rounded-full bg-little transition-all" style={{ width: `${stats.total ? (stats.done / stats.total) * 100 : 0}%` }} />
              </div>
            </div>
            <button onClick={() => setEditing(true)} className="mt-4 flex items-center gap-1.5 text-sm font-medium text-little">
              <RefreshCw size={14} /> Make a new plan
            </button>
          </section>

          {saved.plan.milestones.length > 0 && (
            <section className="mt-6">
              <h2 className="font-semibold">Milestones</h2>
              <ol className="mt-2 space-y-2">
                {saved.plan.milestones.map((m, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm">
                    <Flag size={16} className="mt-0.5 shrink-0 text-akash" />
                    <span className="w-24 shrink-0 text-muted">{formatDay(m.date, today)}</span>
                    <span>{m.goal}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="mt-6 grid gap-4 md:grid-cols-2">
            {saved.plan.days.map((day) => {
              const isToday = day.date === today;
              const past = day.date < today;
              return (
                <article key={day.date} className={`rounded-2xl border p-4 ${isToday ? "border-little bg-surface shadow-sm" : "border-border bg-surface"} ${past ? "opacity-70" : ""}`}>
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-semibold">{formatDay(day.date, today)}</h3>
                    <span className="text-xs text-muted">{day.tasks.reduce((n, t) => n + t.minutes, 0)} min</span>
                  </div>
                  <p className="text-sm text-muted">{day.focus}</p>
                  <ul className="mt-3 space-y-2">
                    {day.tasks.map((t) => {
                      const done = saved.done.includes(t.id);
                      return (
                        <li key={t.id} className="flex items-start gap-2.5">
                          <button
                            onClick={() => toggle(t.id)}
                            role="checkbox"
                            aria-checked={done}
                            aria-label={`Mark ${t.topic} ${done ? "not done" : "done"}`}
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${done ? "border-little bg-little text-white" : "border-border"}`}
                          >
                            {done && <Check size={13} />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm ${done ? "text-muted line-through" : ""}`}>
                              <span className="font-medium">{t.subject}:</span> {t.topic}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                              <span className={`rounded-full px-2 py-0.5 capitalize ${KIND_STYLE[t.kind]}`}>{t.kind}</span>
                              <span className="text-muted">{t.minutes} min</span>
                              {t.kind !== "rest" && (
                                <Link href={`/classroom?ask=${encodeURIComponent(t.ask)}`} className="font-medium text-akash hover:underline">
                                  Start in class →
                                </Link>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </article>
              );
            })}
          </section>
        </>
      )}
    </main>
  );
}
