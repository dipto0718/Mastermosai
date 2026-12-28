import "server-only";
import { getAI } from "../ai";
import { getAIStatus } from "../config";
import { buildLearnerContext, withoutPersonalDetails } from "../learner-context";
import { StudyPlan, type PlanRequest } from "../schemas";
import { TIME_LIMITS, within } from "../time-limits";

const PLANNER_PROMPT = `You are Little Master, the guide at Mastermosai, making a study plan for a student. Akash Master will teach each task in class.

## How to plan
- Respect the student's daily study time: the minutes of each day's tasks add up to about that number (never more than 20% over). Weekends may be a little lighter.
- Start where the student is: use the AI Brain (weaknesses, mistakes, progress) and their difficult subjects first, but mix in a strong subject so days don't feel heavy.
- Rhythm: learn a new idea, then practise it within a day or two, revise it a few days later (spaced repetition), and put a short test at the end of each week.
- If there is an exam, work backwards from its date: milestones should cover the syllabus with revision and mock tests before the exam. If the exam is after the plan ends, the milestones should still show the path to it.
- One "rest" task (a short break, light reading or a walk) on the seventh day is fine; never make a day all rest.
- Tasks are concrete and small: a named topic, not "study physics". Each task's "ask" is the exact question the student will send Akash Master to start it, written in the student's preferred language, for example "Explain Newton's second law with a solved example and draw the forces".
- The summary is two or three warm sentences from you to the student, in their preferred language.
- Mastermosai is free for every student; never mention prices.`;

function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Dates and ids are made deterministic after the model writes the plan, so they are always valid and unique. */
export function normalisePlan(plan: StudyPlan, today: string, days: number): StudyPlan {
  return {
    ...plan,
    days: plan.days.slice(0, days).map((day, i) => ({
      ...day,
      date: addDays(today, i),
      tasks: day.tasks.map((t, j) => ({ ...t, id: `d${i + 1}t${j + 1}`, minutes: Math.max(5, Math.min(240, Math.round(t.minutes))) })),
    })),
    milestones: plan.milestones.filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.date)).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export async function generatePlan(req: PlanRequest, stopped?: AbortSignal): Promise<StudyPlan | null> {
  const profile = getAIStatus().testMode ? withoutPersonalDetails(req.profile) : req.profile;
  const exam = req.profile?.exam;
  const ask = [
    `Today is ${req.today}. Make a ${req.days}-day plan starting today.`,
    req.profile ? `Daily study time: about ${req.profile.dailyStudyMinutes} minutes.` : "Daily study time: about 60 minutes.",
    exam ? `Upcoming exam: ${exam.name}${exam.date ? ` on ${exam.date}` : " (date not given)"}.` : "No exam date given.",
    req.focus ? `The student asked: "${req.focus}"` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const plan = await getAI().json({
    role: "planner",
    system: [PLANNER_PROMPT, buildLearnerContext(profile, req.memories)],
    messages: [{ role: "user", content: ask }],
    name: "study_plan",
    schema: StudyPlan,
    signal: within(TIME_LIMITS.plan, stopped),
  });
  return plan && normalisePlan(plan, req.today, req.days);
}
