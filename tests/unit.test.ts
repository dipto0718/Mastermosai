import { describe, expect, it } from "vitest";
import { z } from "zod";
import katex from "katex";
import { smoothPath } from "@/components/whiteboard/BoardCanvas";
import { decodeEvents, encodeEvent } from "@/lib/events";
import { parseExpression, plotGraph } from "@/lib/graph";
import { buildLearnerContext, historyToMessages } from "@/lib/learner-context";
import { cleanLatex, normaliseMaths } from "@/lib/latex";
import { checkNotes, mergeMemories } from "@/lib/memory";
import { PYTHAGORAS_BOARD } from "@/lib/sample-board";
import { safeNextPath } from "@/lib/safe-redirect";
import { GuideRequest, LearnerProfile, type LearnerMemory } from "@/lib/schemas";
import { Board, liveBoardFromPartial, validateBoard } from "@/lib/whiteboard";

describe("whiteboard validation", () => {
  it("accepts the demo board", () => {
    expect(validateBoard(PYTHAGORAS_BOARD).ok).toBe(true);
  });

  it("rejects off-board coordinates and too many steps with a readable error", () => {
    const bad = { title: "x", steps: [{ caption: "c", elements: [{ type: "point", x: 5000, y: 10 }] }] };
    const r = validateBoard(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/steps\.0\.elements\.0\.x/);
    const tooMany = { title: "x", steps: Array.from({ length: 13 }, () => ({ caption: "c", elements: [] })) };
    expect(validateBoard(tooMany).ok).toBe(false);
  });

  it("fills defaults (colour) and produces a JSON schema for the tool", () => {
    const r = validateBoard({ title: "t", steps: [{ caption: "c", elements: [{ type: "text", x: 10, y: 10, text: "hi" }] }] });
    expect(r.ok && r.board.steps[0].elements[0]).toMatchObject({ color: "white", size: 28 });
    const schema = z.toJSONSchema(Board, { io: "input" }) as { type: string; required: string[] };
    expect(schema.type).toBe("object");
    expect(schema.required).toEqual(["title", "steps"]);
  });

  it("draws smooth curves that start at the first point", () => {
    expect(smoothPath([[0, 0], [50, 50], [100, 0]], false)).toMatch(/^M 0 0 C /);
  });
});

describe("AI Brain memory merge", () => {
  it("updates one row for a repeat fact about the same topic", () => {
    const existing: LearnerMemory[] = [{ kind: "weakness", subject: "Maths", topic: "Fractions", fact: "Confuses numerator", confidence: 0.5 }];
    const merged = mergeMemories(existing, [{ kind: "weakness", subject: "maths ", topic: "fractions", fact: "Now adds unlike denominators wrongly", confidence: 0.8 }], "2026-11-20T00:00:00Z");
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ fact: "Now adds unlike denominators wrongly", confidence: 0.8 });
  });

  it("keeps different kinds separate", () => {
    const merged = mergeMemories([], [
      { kind: "strength", subject: "Maths", topic: "Algebra", fact: "a", confidence: 1 },
      { kind: "weakness", subject: "Maths", topic: "Algebra", fact: "b", confidence: 1 },
    ]);
    expect(merged).toHaveLength(2);
  });
});

describe("honest class notes", () => {
  const claim = (kind: "progress" | "strength" | "mistake" | "weakness", evidence: string, studentDidWork = true) => ({ subject: "Maths", summary: "s", memories: [{ kind, subject: "Maths", topic: "T", fact: "claimed", confidence: 0.9, evidence, studentDidWork }] });
  const asked = { message: "How do I solve 2x + 3 = 11?", history: [], image: null, pdf: null };
  const answered = { ...asked, message: "I got x = 5 because 10/2 = 5", history: [{ speaker: "akash_master" as const, text: "Try 2x = 10" }] };
  const facts = (r: ReturnType<typeof checkNotes>) => r.memories.map((m) => m.fact);

  it("doesn't credit a student who only asked", () => {
    expect(facts(checkNotes(claim("progress", "solve 2x + 3 = 11"), asked, null))).toEqual([]);
    expect(facts(checkNotes(claim("progress", "solve 2x + 3 = 11", false), answered, null))).toEqual([]);
  });
  it("credits real work, when the student's own words show it", () => {
    expect(facts(checkNotes(claim("strength", "I got x = 5"), answered, null))).toEqual(["claimed"]);
    expect(facts(checkNotes(claim("strength", "I used substitution"), answered, null))).toEqual([]); // never said
    expect(facts(checkNotes(claim("mistake", "", true), { ...asked, image: "data:image/jpeg;base64,AA" }, null))).toEqual(["claimed"]); // the work is in the photo
  });
  it("keeps a difficulty the student described, and records what was taught as taught", () => {
    const r = checkNotes(claim("weakness", "How do I solve"), asked, "Linear equations");
    expect(r.memories).toMatchObject([{ kind: "progress", topic: "Linear equations", fact: expect.stringMatching(/has taught this/) }, { kind: "weakness" }]);
  });
});

describe("learner context and history", () => {
  const profile = LearnerProfile.parse({ name: "Riya", level: "Class 9-10", language: "bengali", exam: { name: "Board exams" } });

  it("is deterministic and puts the most confident memories first", () => {
    const mems: LearnerMemory[] = Array.from({ length: 50 }, (_, i) => ({ kind: "progress", subject: "S", topic: `t${i}`, fact: `f${i}`, confidence: i / 50 }));
    const a = buildLearnerContext(profile, mems);
    const b = buildLearnerContext(profile, [...mems].reverse());
    expect(a).toBe(b);
    expect(a).toContain("Preferred language: bengali");
    expect(a.indexOf("t49")).toBeLessThan(a.indexOf("t48"));
    expect(a).not.toContain(": f9\n"); // only the top 40 are kept
  });

  it("keeps the last 12 turns, starts with the user, and shows boards as titles", () => {
    const history = Array.from({ length: 20 }, (_, i) => ({
      speaker: i % 2 ? ("akash_master" as const) : ("student" as const),
      text: `m${i}`,
      boardTitles: i === 19 ? ["Circles"] : undefined,
    }));
    const msgs = historyToMessages(history);
    expect(msgs[0].role).toBe("user");
    expect(msgs.length).toBeLessThanOrEqual(12);
    expect(msgs.at(-1)?.content).toContain("[Drew on the whiteboard: Circles]");
  });
});

describe("request validation and helpers", () => {
  it("rejects non-image data URLs and empty messages", () => {
    expect(GuideRequest.safeParse({ message: "hi", image: "data:text/html;base64,AAAA" }).success).toBe(false);
    expect(GuideRequest.safeParse({ message: "   " }).success).toBe(false);
    expect(GuideRequest.safeParse({ message: "hi" }).success).toBe(true);
  });

  it("only allows same-site redirects", () => {
    expect(safeNextPath("/classroom?x=1")).toBe("/classroom?x=1");
    expect(safeNextPath("//evil.example")).toBe("/classroom");
    expect(safeNextPath("https://evil.example")).toBe("/classroom");
    expect(safeNextPath("/\\evil.example")).toBe("/classroom");
  });

  it("round-trips NDJSON events across chunk boundaries", () => {
    const wire = encodeEvent({ type: "akash_delta", text: "a\nb" }) + encodeEvent({ type: "done" });
    const first = decodeEvents(wire.slice(0, 10));
    const second = decodeEvents(first.rest + wire.slice(10));
    expect([...first.events, ...second.events]).toEqual([{ type: "akash_delta", text: "a\nb" }, { type: "done" }]);
  });

  it("puts one-line display equations on their own lines", () => {
    expect(normaliseMaths("So $$a^2+b^2=c^2$$ holds")).toContain("\n$$\na^2+b^2=c^2\n$$\n");
  });

  it("shows formulas that arrive with doubled backslashes or a bare percent sign", () => {
    // Taken from a real lesson that showed "ParseError" to the student.
    const real = String.raw`\\text{Profit \\%} = \\frac{120}{800} \\times 100 = 15\\%`.replace(/\\\\/g, "\\\\");
    const cleaned = cleanLatex(real);
    expect(() => katex.renderToString(real)).toThrow();
    expect(() => katex.renderToString(cleaned)).not.toThrow();
    expect(cleaned).toBe(String.raw`\text{Profit \%} = \frac{120}{800} \times 100 = 15\%`);
    expect(cleanLatex("15%")).toBe(String.raw`15\%`);
  });
  it("leaves correct LaTeX and code alone", () => {
    for (const ok of [String.raw`\frac{1}{2} \times 15\%`, String.raw`\begin{aligned} a &= b \\ c &= d \end{aligned}`, "x^2 - 4"]) expect(cleanLatex(ok)).toBe(ok);
    const code = "```python\nprint('$$5% off$$')\n``` and `a \\\\times b`";
    expect(normaliseMaths(code)).toBe(code);
  });
  it("accepts the other common way of marking maths", () => {
    expect(normaliseMaths(String.raw`so \(x > 2\) and \[y = 3\]`)).toMatch(/so \$x > 2\$ and\s+\$\$\ny = 3\n\$\$/);
  });
});

describe("repairing boards", () => {
  const board = (elements: unknown[]) => ({ title: "t", steps: [{ caption: "c", elements }] });
  it("reads a number wrapped in a list as the number", () => {
    const r = validateBoard(board([{ type: "circle", cx: [150], cy: [300], r: [12] }]));
    expect(r.ok && r.board.steps[0].elements[0]).toMatchObject({ cx: 150, cy: 300, r: 12 });
  });
  it("zooms the whole board out when the working runs off the edge, keeping its proportions", () => {
    const r = validateBoard(board([
      { type: "text", x: 60, y: 60, text: "first", size: 30 },
      { type: "line", from: [60, 400], to: [460, 400] },
      { type: "text", x: 60, y: 760, text: "last", size: 30 },
    ]));
    expect(r.ok && r.board.steps[0].elements).toMatchObject([
      { x: 45, y: 45, size: 22.5 },
      { from: [45, 300], to: [345, 300] },
      { x: 45, y: 570 },
    ]);
  });
  it("still sends back a board that is far too long or has negative positions", () => {
    expect(validateBoard(board([{ type: "point", x: 10, y: 2000 }])).ok).toBe(false);
    expect(validateBoard(board([{ type: "point", x: -100, y: 10 }])).ok).toBe(false);
  });
  it("leaves out one bad shape from a big drawing, but not from a small one", () => {
    const good = Array.from({ length: 5 }, (_, i) => ({ type: "point", x: 10 * i, y: 10 }));
    const r = validateBoard(board([...good, { type: "arc", from: [1, 1], to: [2, 2] }]));
    expect(r.ok && r.board.steps[0].elements).toHaveLength(5);
    expect(r.ok && r.dropped).toEqual([expect.stringMatching(/^step 1, arc: /)]);
    expect(validateBoard(board([...good.slice(0, 3), { type: "arc" }])).ok).toBe(false);
  });
  it("repairs a live board the same way", () => {
    const live = liveBoardFromPartial(board([{ type: "point", x: [10], y: 760 }, { type: "point" }]));
    expect(live?.steps[0].elements).toMatchObject([{ x: 7.5, y: 570 }]);
  });
});

describe("exact graphs", () => {
  it("reads expressions the way they are written in class", () => {
    const at = (e: string, x: number) => parseExpression(e)?.(x);
    expect(at("x^2 - 4", 3)).toBe(5);
    expect(at("y = -x^2 + 2x", 3)).toBe(-3);
    expect(at("(x-1)(x+2)", 2)).toBe(4);
    expect(at("2^-x", 1)).toBe(0.5);
    expect(at("3sin(2x)/2", Math.PI / 4)).toBeCloseTo(1.5);
    expect(at("f(x) = x³ − √", 1)).toBeUndefined();
    for (const bad of ["", "x +", "(x", "alert(1)", "constructor", "x;1", "y"]) expect(parseExpression(bad), bad).toBeNull();
  });
  it("puts the curve, the zeros and the vertex where they belong", () => {
    const g = { x: 500, y: 100, width: 400, height: 400, expression: "x^2 - 4", xMin: -4, xMax: 4, points: [{ x: 0, y: -4, label: "V" }, { x: 2, y: 0, label: "" }] };
    const plot = plotGraph(g)!;
    const [vertex, root] = plot.points;
    expect(plot.yAxisX).toBe(700);
    expect(vertex.x).toBe(700);
    expect(root).toMatchObject({ x: 800, y: plot.xAxisY });
    expect(Math.max(...plot.curves[0].map((p) => p[1]))).toBeCloseTo(vertex.y, 0); // the lowest point of the curve
  });
  it("breaks the curve at an asymptote instead of joining across it", () => {
    const box = { x: 0, y: 0, width: 400, height: 400, xMin: -3, xMax: 3, points: [] };
    expect(plotGraph({ ...box, expression: "1/x" })?.curves).toHaveLength(2);
    expect(plotGraph({ ...box, expression: "sqrt(x - 10)" })).toBeNull();
  });
  it("drops hand-placed axes and points beside an exact graph", () => {
    const r = validateBoard({ title: "t", steps: [{ caption: "c", elements: [{ type: "axes", origin: [100, 300], xLength: 200, yLength: 200 }, { type: "graph", expression: "x" }] }, { caption: "d", elements: [{ type: "point", x: 1, y: 1 }, { type: "text", x: 1, y: 100, text: "a" }] }] });
    expect(r.ok && r.board.steps.map((s) => s.elements.map((e) => e.type))).toEqual([["graph"], ["text"]]);
  });
  it("needs only the expression on a board, and refuses one it can't read", () => {
    const draw = (expression: string) => validateBoard({ title: "t", steps: [{ caption: "c", elements: [{ type: "graph", expression }] }] });
    const r = draw("x^2 - 4");
    expect(r.ok && r.board.steps[0].elements[0]).toMatchObject({ xMin: -5, xMax: 5, color: "yellow" });
    expect(draw("x squared")).toMatchObject({ ok: false, error: expect.stringContaining("can't be read") });
  });
});

describe("spacing lines of working", () => {
  const ys = (elements: unknown[]) => {
    const r = validateBoard({ title: "t", steps: [{ caption: "c", elements }] });
    return r.ok ? r.board.steps[0].elements.map((e) => ("y" in e ? e.y : 0)) : [];
  };
  const line = (y: number, x = 60) => ({ type: "text", x, y, text: "working", size: 30 });
  it("moves overlapping lines apart and keeps a box around its line", () => {
    const r = ys([line(100), line(120), line(140), { type: "rect", x: 50, y: 120, width: 200, height: 20 }]);
    expect(r[1] - r[0]).toBeCloseTo(43.5);
    expect(r[2] - r[1]).toBeCloseTo(43.5);
    expect(r[3]).toBe(r[1]);
  });
  it("leaves well-spaced lines, columns and figures alone", () => {
    expect(ys([line(100), line(150), line(110, 500)])).toEqual([100, 150, 110]);
    expect(ys([line(100), line(110), { type: "point", x: 5, y: 5 }])).toEqual([100, 110, 5]);
  });
});

describe("formulas written as board text", () => {
  const draw = (text: string) => {
    const r = validateBoard({ title: "t", steps: [{ caption: "c", elements: [{ type: "text", x: 10, y: 10, text, size: 30, color: "blue" }] }] });
    return r.ok ? r.board.steps[0].elements[0] : r.error;
  };
  it("turns them into maths and keeps their words readable", () => {
    expect(draw("s = ut + \\frac{1}{2}at^2")).toEqual({ type: "math", x: 10, y: 10, size: 30, color: "blue", latex: "s\\ =\\ ut\\ +\\ \\frac{1}{2}at^2" });
    expect(draw("Area = \\pi r^2")).toMatchObject({ type: "math", latex: "\\text{Area}\\ =\\ \\pi r^2" });
  });
  it("leaves ordinary words alone, in any script", () => {
    for (const t of ["t = 5 s (time cannot be negative)", "আলোর প্রতিসরণ", "x_1 and A/B"]) expect(draw(t)).toMatchObject({ type: "text", text: t });
  });
});

describe("live drawing", () => {
  it("shows only complete, valid elements of a partially streamed board", () => {
    const partial = {
      title: "Circle",
      steps: [
        { caption: "Draw it", elements: [{ type: "circle", cx: 100, cy: 100, r: 50 }, { type: "point", x: 9999, y: 0 }] },
        { caption: "Label", elements: [{ type: "text", x: 10, y: 10, text: "r" }, { type: "text", x: 20, y: 20, text: "hal" }] },
      ],
    };
    const live = liveBoardFromPartial(partial);
    expect(live?.steps[0].elements).toHaveLength(1); // invalid point dropped
    expect(live?.steps[1].elements).toEqual([expect.objectContaining({ text: "r" })]); // half-written last element held back
  });

  it("returns nothing until there is something to draw", () => {
    expect(liveBoardFromPartial({ title: "T" })).toBeNull();
    expect(liveBoardFromPartial({ title: "T", steps: [{ caption: "c", elements: [{ type: "text" }] }] })).toBeNull();
    expect(liveBoardFromPartial(null)).toBeNull();
  });
});

describe("uploads", () => {
  it("accepts a PDF data URL and rejects other types or oversize files", () => {
    const ok = { message: "hi", pdf: { name: "a.pdf", dataUrl: "data:application/pdf;base64,AAAA" } };
    expect(GuideRequest.safeParse(ok).success).toBe(true);
    expect(GuideRequest.safeParse({ message: "hi", pdf: { name: "a.pdf", dataUrl: "data:text/html;base64,AAAA" } }).success).toBe(false);
    const big = { message: "hi", pdf: { name: "a.pdf", dataUrl: "data:application/pdf;base64," + "A".repeat(4_300_000) } };
    expect(GuideRequest.safeParse(big).success).toBe(false);
  });
});
