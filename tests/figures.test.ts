import { describe, expect, it } from "vitest";
import { drawFigure, electronShells, FIGURE_HEIGHT, FIGURE_NAMES, FIGURE_WIDTH, isTriangle, lensImage, refractionAngle, totalResistance, type FigureSpec, type Primitive } from "@/lib/figures";
import { pictureFor } from "@/lib/pictures";
import { inLanguage, validateBoard } from "@/lib/whiteboard";

const board = (...steps: unknown[][]) => validateBoard({ title: "t", steps: steps.map((elements) => ({ caption: "c", elements })) });
const elements = (r: ReturnType<typeof board>) => (r.ok ? r.board.steps.flatMap((s) => s.elements) : []);
const texts = (parts: Primitive[]) => parts.flatMap((p) => (p.type === "text" ? [p.text] : []));

describe("the science in the figures", () => {
  it("bends light by Snell's law, and reflects it inside when it can't get out", () => {
    expect(refractionAngle(45, "air", "glass")).toBeCloseTo(28.13, 1);
    expect(refractionAngle(30, "water", "air")).toBeCloseTo(41.7, 1);
    expect(refractionAngle(60, "glass", "air")).toBeNull();
    expect(texts(drawFigure({ name: "refraction", language: "english", angle: 60, fromMedium: "glass", toMedium: "air" }))).toContain("Total internal reflection");
  });
  it("forms lens images where the lens formula puts them", () => {
    expect(lensImage(30, 10, true)).toBeCloseTo(15); // real, beyond F
    expect(lensImage(6, 10, true)).toBeCloseTo(-15); // virtual, on the object's side
    expect(lensImage(20, 10, false)).toBeCloseTo(-6.667, 2);
    expect(texts(drawFigure({ name: "convex_lens", language: "english", objectDistance: 10, focalLength: 10 }))).toContain("Image at infinity");
  });
  it("adds resistors correctly both ways", () => {
    expect(totalResistance([4, 6], false)).toBe(10);
    expect(totalResistance([4, 6], true)).toBeCloseTo(2.4);
    expect(texts(drawFigure({ name: "series_circuit", language: "english", resistors: [4, 6], voltage: 12 }))).toEqual(expect.arrayContaining(["R = 10 Ω", "I = V/R = 1.2 A"]));
  });
  it("fills electron shells as 2, 8, 8, 2", () => {
    expect(electronShells(1)).toEqual([1]);
    expect(electronShells(11)).toEqual([2, 8, 1]);
    expect(electronShells(20)).toEqual([2, 8, 8, 2]);
  });
  it("draws a triangle to scale with its right angle at the right corner", () => {
    const parts = drawFigure({ name: "triangle", language: "english", sides: [9, 12, 15], labels: ["9 cm", "12 cm", "?"] });
    const outline = parts.find((p) => p.type === "path")!;
    const [a, b, c] = outline.type === "path" ? outline.points : [];
    const d = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    expect(d(a, b) / d(b, c)).toBeCloseTo(9 / 12);
    expect(d(c, a) / d(b, c)).toBeCloseTo(15 / 12);
    expect(parts.filter((p) => p.type === "path")).toHaveLength(2); // the outline and the square in the corner
    expect(drawFigure({ name: "triangle", language: "english", sides: [5, 6, 7] }).filter((p) => p.type === "path")).toHaveLength(1);
    expect(isTriangle([1, 2, 5])).toBe(false);
  });
});

describe("every figure", () => {
  const variants: Partial<FigureSpec>[] = [
    {},
    { angle: 5 },
    { angle: 85 },
    { angle: 85, fromMedium: "diamond", toMedium: "air" },
    { angle: 60, fromMedium: "air", toMedium: "diamond" },
    { objectDistance: 100, focalLength: 5 },
    { objectDistance: 11, focalLength: 10 },
    { objectDistance: 3, focalLength: 50 },
    { resistors: [1000], voltage: 230 },
    { resistors: [1, 2, 3] },
    { sides: [5, 8, 11] },
    { sides: [2, 11, 12] },
    { min: 0, max: 100, marks: [0, 50, 100] },
    { protons: 1, neutrons: 0, symbol: "H" },
    { protons: 20, neutrons: 20, symbol: "Ca" },
  ];
  it("stays inside its space, with real numbers, in every language", () => {
    for (const name of FIGURE_NAMES)
      for (const language of ["english", "hindi", "bengali"] as const)
        for (const v of variants)
          for (const p of drawFigure({ name, language, ...v })) {
            const at = `${name} ${JSON.stringify(v)} ${JSON.stringify(p)}`;
            const points = p.type === "text" || p.type === "point" ? [[p.x, p.y]] : p.type === "circle" ? [[p.cx - p.r, p.cy - p.r], [p.cx + p.r, p.cy + p.r]] : p.type === "path" ? p.points : [p.from, p.to];
            for (const [x, y] of points) {
              expect(Number.isFinite(x) && Number.isFinite(y), at).toBe(true);
              expect(x >= -6 && x <= FIGURE_WIDTH + 6 && y >= -6 && y <= FIGURE_HEIGHT + 6, at).toBe(true);
            }
          }
  });
  it("labels itself in the student's language", () => {
    const r = board([{ type: "figure", name: "refraction" }]);
    const name = (language: string) => {
      const el = r.ok && inLanguage(r.board, language).steps[0].elements[0];
      return el && el.type === "figure" ? texts(drawFigure(el)) : [];
    };
    expect(name("bengali")).toContain("আপতিত রশ্মি");
    expect(name("hindi")).toContain("आपतित किरण");
    expect(name("banglish")).toContain("Incident ray");
  });
});

describe("a board with a figure", () => {
  it("puts the figure on the right and the working on the left, never overlapping", () => {
    const lines = Array.from({ length: 12 }, (_, i) => ({ type: "text", x: 60 + i * 30, y: 100 + i * 8, text: `A rather long line of working number ${i}`, size: 34 }));
    const all = elements(board([{ type: "figure", name: "human_eye", x: 0, y: 0 }, ...lines]));
    const figure = all.find((e) => e.type === "figure")!;
    const writing = all.filter((e) => e.type === "text");
    expect(figure).toMatchObject({ x: 500 });
    expect(writing).toHaveLength(12);
    writing.forEach((w, i) => {
      expect(w.x + w.text.length * w.size * 0.5).toBeLessThan(510);
      expect(w.y).toBeLessThan(600);
      if (i) expect(w.y - writing[i - 1].y).toBeGreaterThanOrEqual(w.size);
    });
  });
  it("removes hand-drawn shapes and loose labels that would contradict it", () => {
    const all = elements(board([{ type: "figure", name: "refraction" }, { type: "arrow", from: [10, 10], to: [50, 50] }, { type: "text", x: 700, y: 100, text: "Incident ray" }, { type: "text", x: 40, y: 100, text: "n1 sin i = n2 sin r" }]));
    expect(all.map((e) => e.type)).toEqual(["figure", "text"]);
  });
  it("gives several figures their own space and fills the board when there is no writing", () => {
    const two = elements(board([{ type: "figure", name: "series_circuit" }], [{ type: "figure", name: "parallel_circuit" }]));
    expect(two).toMatchObject([{ x: 170, y: 30 }, { x: 170, y: 300 }]);
  });
  it("keeps lists of one, and refuses an impossible triangle", () => {
    expect(elements(board([{ type: "figure", name: "number_line", marks: [3] }]))).toMatchObject([{ marks: [3] }]);
    expect(board([{ type: "figure", name: "triangle", sides: [1, 2, 9] }])).toMatchObject({ ok: false, error: expect.stringContaining("no triangle") });
  });
});

describe("knowing which exact picture a question needs", () => {
  it("recognises it in three languages", () => {
    const cases: [string, string][] = [
      ["আলোর প্রতিসরণ কী? একটা ছবি এঁকে বোঝাও", "refraction"],
      ["Draw the structure of a sodium atom", "atom"],
      ["मानव नेत्र का चित्र बनाकर समझाओ", "human_eye"],
      ["Two resistors of 4 and 6 ohm are connected in parallel", "parallel_circuit"],
      ["Explain Ohm's law", "series_circuit"],
      ["उत्तल लेंस से प्रतिबिंब कैसे बनता है?", "convex_lens"],
      ["Draw the graph of y = x^2 - 4", "graph"],
      ["y = 2x - 3 এর লেখচিত্র আঁকো", "graph"],
      ["উদ্ভিদ কোষ এঁকে দেখাও", "plant_cell"],
      ["Show -3 on a number line", "number_line"],
    ];
    for (const [q, want] of cases) expect(pictureFor(q), q).toBe(want);
  });
  it("doesn't insist on one for anything else", () => {
    for (const q of ["How do I solve 5x - 4 = 11?", "I got x = 5 because 3x = 15", "What is the atomic mass of sodium?", "Find the sum of the series 1 + 2 + 3", "Are these lines parallel?", "I need time for reflection on my goals", "Write a paragraph about graphs in newspapers", "My eye hurts"]) expect(pictureFor(q), q).toBeNull();
  });
  it("falls back to the planned topic when the student's words don't say", () => {
    expect(pictureFor("explain this again please", "Refraction of light")).toBe("refraction");
  });
});
