import type { ClassNotes, GuideRequest, LearnerMemory, NotesDraft } from "./schemas";

export function memoryKey(m: Pick<LearnerMemory, "kind" | "subject" | "topic">) {
  return `${m.kind}|${m.subject.trim().toLowerCase()}|${m.topic.trim().toLowerCase()}`;
}

/** Merge new notes into the AI Brain: one memory per kind + subject + topic, updated rather than duplicated. */
export function mergeMemories(
  existing: LearnerMemory[],
  incoming: ClassNotes["memories"],
  now = new Date().toISOString(),
): LearnerMemory[] {
  const byKey = new Map(existing.map((m) => [memoryKey(m), m]));
  for (const m of incoming) {
    byKey.set(memoryKey(m), {
      kind: m.kind,
      subject: m.subject.trim(),
      topic: m.topic.trim(),
      fact: m.fact.trim(),
      confidence: Math.max(0, Math.min(1, m.confidence)),
      updatedAt: now,
    });
  }
  return [...byKey.values()];
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/**
 * Keeps only what the student's own message supports. Asking a question shows an interest or a difficulty, never a
 * success: "can do it" and "got it wrong" need the student to have answered something or sent their working.
 * What was taught is recorded as exactly that.
 */
export function checkNotes(draft: NotesDraft, req: Pick<GuideRequest, "message" | "history" | "image" | "pdf">, taught: string | null): ClassNotes {
  const said = plain(req.message);
  const sentWork = Boolean(req.image || req.pdf);
  const answering = sentWork || req.history.some((t) => t.speaker === "akash_master");
  const memories: ClassNotes["memories"] = draft.memories
    .filter((m) => {
      const quoted = plain(m.evidence).length > 1 && said.includes(plain(m.evidence));
      const aboutWork = m.kind === "strength" || m.kind === "progress" || m.kind === "mistake";
      return (quoted || sentWork) && (!aboutWork || (answering && m.studentDidWork));
    })
    .map(({ kind, subject, topic, fact, confidence }) => ({ kind, subject, topic, fact, confidence }));
  if (taught && !memories.some((m) => m.kind === "progress")) {
    memories.unshift({ kind: "progress", subject: draft.subject, topic: taught.slice(0, 120), fact: "Akash Master has taught this. Not yet checked whether the student can do it alone.", confidence: 0.5 });
  }
  return { summary: draft.summary, memories: memories.slice(0, 3) };
}
