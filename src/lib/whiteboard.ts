import { z } from "zod";
import { FIGURE_NAMES, isTriangle, MEDIA } from "./figures";
import { parseExpression } from "./graph";

/** Fixed board coordinate space so a board looks the same on every screen. */
export const BOARD_WIDTH = 1000;
export const BOARD_HEIGHT = 600;

/** Chalk colours. Each one carries a meaning Akash Master uses consistently. */
export const CHALK_COLOURS = ["white", "yellow", "blue", "pink", "green", "orange"] as const;
export const ChalkColour = z.enum(CHALK_COLOURS);
export type ChalkColour = z.infer<typeof ChalkColour>;

export const CHALK_HEX: Record<ChalkColour, string> = {
  white: "#f4f1e8",
  yellow: "#f7d774",
  blue: "#8ec9ff",
  pink: "#f6a5c0",
  green: "#9be39b",
  orange: "#ffb37a",
};

const X = z.number().min(0).max(BOARD_WIDTH);
const Y = z.number().min(0).max(BOARD_HEIGHT);
const Point = z.tuple([X, Y]);
const colour = ChalkColour.default("white");

const TextEl = z.object({
  type: z.literal("text"),
  x: X,
  y: Y,
  text: z.string().min(1).max(200),
  size: z.number().min(12).max(72).default(28),
  color: colour,
});
const MathEl = z.object({
  type: z.literal("math"),
  x: X,
  y: Y,
  latex: z.string().min(1).max(400),
  size: z.number().min(12).max(72).default(30),
  color: colour,
});
const LineEl = z.object({
  type: z.enum(["line", "arrow"]),
  from: Point,
  to: Point,
  color: colour,
  dashed: z.boolean().default(false),
});
const RectEl = z.object({
  type: z.literal("rect"),
  x: X,
  y: Y,
  width: z.number().min(1).max(BOARD_WIDTH),
  height: z.number().min(1).max(BOARD_HEIGHT),
  color: colour,
});
const CircleEl = z.object({
  type: z.literal("circle"),
  cx: X,
  cy: Y,
  r: z.number().min(1).max(300),
  color: colour,
});
const PathEl = z.object({
  type: z.literal("path"),
  points: z.array(Point).min(2).max(200),
  smooth: z.boolean().default(false).describe("Draw as a smooth curve through the points"),
  closed: z.boolean().default(false),
  color: colour,
});
const PointEl = z.object({
  type: z.literal("point"),
  x: X,
  y: Y,
  label: z.string().max(40).default(""),
  color: colour,
});
const AxesEl = z.object({
  type: z.literal("axes"),
  origin: Point,
  xLength: z.number().min(20).max(BOARD_WIDTH),
  yLength: z.number().min(20).max(BOARD_HEIGHT),
  xLabel: z.string().max(20).default("x"),
  yLabel: z.string().max(20).default("y"),
  color: colour,
});

/** Where the app puts a graph or figure. Never asked of the teacher: `arrangeBesideArt` decides. */
const Place = {
  x: X.default(500),
  y: Y.default(50),
  width: z.number().min(80).max(BOARD_WIDTH).default(470),
  height: z.number().min(80).max(BOARD_HEIGHT).default(500),
};

/** An exact plot of y = an expression in x. The app does the maths and the scale. */
const GraphSpec = z.object({
    type: z.literal("graph"),
    expression: z
      .string()
      .max(120)
      .refine((e) => parseExpression(e) !== null, "can't be read: use x, numbers, + - * / ^, brackets, sin cos tan sqrt abs ln log exp, pi")
      .describe("The right-hand side of y = ..., for example x^2 - 4 or 2sin(x)"),
    xMin: z.number().default(-5),
    xMax: z.number().default(5),
    points: z
      .array(z.object({ x: z.number(), y: z.number(), label: z.string().max(40).default("") }))
      .max(10)
      .default([])
      .describe("Points to mark, in the graph's own units, for example the vertex"),
    color: ChalkColour.default("yellow"),
  });
const rising = (g: { xMin: number; xMax: number }) => g.xMax > g.xMin;
const GraphEl = GraphSpec.extend(Place).refine(rising, "xMax must be greater than xMin");

/** An accurate ready-made diagram, drawn by the app from its name and values. */
const FigureSpec = z.object({
  type: z.literal("figure"),
  name: z.enum(FIGURE_NAMES),
  angle: z.number().min(5).max(85).optional().describe("refraction, reflection: angle of incidence in degrees"),
  fromMedium: z.enum(MEDIA).optional().describe("refraction: where the light comes from"),
  toMedium: z.enum(MEDIA).optional().describe("refraction: what it enters"),
  objectDistance: z.number().positive().max(10_000).optional().describe("lenses: distance of the object, a positive number"),
  focalLength: z.number().positive().max(10_000).optional().describe("lenses: a positive number, in the same unit"),
  resistors: z.array(z.number().positive()).min(1).max(3).optional().describe("circuits: resistances in ohms"),
  voltage: z.number().positive().optional().describe("circuits: battery voltage"),
  sides: z.array(z.number().positive()).length(3).optional().describe("triangle: lengths of AB, BC and CA"),
  labels: z.array(z.string().max(14)).max(8).optional().describe("triangle: what to write on AB, BC and CA, such as 9 cm or x; number_line: names for the marks"),
  min: z.number().optional().describe("number_line: first number"),
  max: z.number().optional().describe("number_line: last number"),
  marks: z.array(z.number()).max(8).optional().describe("number_line: numbers to mark"),
  symbol: z.string().max(3).optional().describe("atom: chemical symbol"),
  protons: z.number().int().min(1).max(20).optional().describe("atom"),
  neutrons: z.number().int().min(0).max(30).optional().describe("atom"),
});
const possible = (f: { name: string; sides?: number[] }) => f.name !== "triangle" || !f.sides || isTriangle(f.sides);
const FigureEl = FigureSpec.extend({ ...Place, language: z.enum(["english", "hindi", "bengali"]).default("english") }).refine(possible, "no triangle has these sides");

/** Formulas sometimes arrive as plain text ("s = ut + \\frac{1}{2}at^2"), which would show the raw code on the board. */
function textAsMath<T extends { type: string }>(el: T): T {
  if (el.type !== "text") return el;
  const { text, ...rest } = el as unknown as z.infer<typeof TextEl>;
  if (!/\\[a-zA-Z]{2,}|[\^_]\{|[\w)]\^[\w(]/.test(text)) return el;
  const latex = text
    .replace(/\$/g, "")
    .replace(/(\\[a-zA-Z]+)|([\p{L}\p{M}]{3,})/gu, (_m, command: string | undefined, word: string) => command ?? `\\text{${word}}`)
    .replace(/(?<!\\[a-zA-Z]*) /g, "\\ ");
  return { ...rest, type: "math", latex } as unknown as T;
}

const AnyElement = z.discriminatedUnion("type", [
  TextEl,
  MathEl,
  LineEl,
  RectEl,
  CircleEl,
  PathEl,
  PointEl,
  AxesEl,
  GraphEl,
  FigureEl,
]);
export const BoardElement = AnyElement.transform(textAsMath);
export type BoardElement = z.infer<typeof BoardElement>;

export const BoardStep = z.object({
  caption: z.string().min(1).max(300),
  elements: z.array(BoardElement).max(30),
});
export type BoardStep = z.infer<typeof BoardStep>;

export const Board = z.object({
  title: z.string().min(1).max(120),
  steps: z.array(BoardStep).min(1).max(12),
});
export type Board = z.infer<typeof Board>;

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const X_KEYS = ["x", "cx"];
const Y_KEYS = ["y", "cy"];
const LENGTH_KEYS = ["r", "width", "height", "size", "xLength", "yLength"];
const PAIR_KEYS = ["from", "to", "origin"];
const MARGIN = 30;
/** Zooming out further than this would make a board too small to read, so it is sent back instead. */
const SMALLEST_ZOOM = 0.5;

/** A single value wrapped in a list ("x": [100], "color": ["white"]) means the value. */
function unwrapValues(el: unknown): unknown {
  if (!isObject(el)) return el;
  const lists = new Set(["resistors", "sides", "labels", "marks", "points"]);
  const single = (v: unknown) => Array.isArray(v) && v.length === 1 && (isNumber(v[0]) || typeof v[0] === "string");
  return Object.fromEntries(Object.entries(el).map(([key, v]) => [key, !lists.has(key) && single(v) ? (v as unknown[])[0] : v]));
}

const elementsOf = (step: unknown): Raw[] => (isObject(step) && Array.isArray(step.elements) ? step.elements.filter(isObject) : []);
const isArt = (el: Raw) => el.type === "graph" || el.type === "figure";
const isWriting = (el: Raw) => el.type === "text" || el.type === "math";

/** Roughly how wide a line of writing is, in board units. */
function writtenWidth(el: Raw): number {
  const size = isNumber(el.size) ? el.size : 28;
  if (el.type === "math") {
    const seen = String(el.latex ?? "").replace(/\\text\{([^}]*)\}/g, "$1").replace(/\\frac|[{}^_]/g, "").replace(/\\[a-zA-Z]+/g, "m").replace(/\\ /g, " ");
    return seen.length * size * 0.52;
  }
  return Array.from(String(el.text ?? "")).reduce((w, c) => w + (/\p{M}/u.test(c) ? 0.15 : /[\u0900-\u09ff]/.test(c) ? 0.62 : 0.48), 0) * size;
}

const COLUMN_LEFT = 36;
const ART_LEFT = 500;

/**
 * A board with an exact graph or figure is laid out by the app: the art on the right, the working flowing down the
 * left in the order it was written, sized to fit. Shapes placed by hand would contradict the art, so they go, and
 * so do loose labels meant for it, because it carries its own.
 */
function arrangeBesideArt(steps: unknown[]): unknown[] {
  const all = steps.flatMap(elementsOf);
  const art = all.filter(isArt);
  const isLooseLabel = (el: Raw) => el.type === "text" && isNumber(el.x) && el.x >= ART_LEFT - 40 && String(el.text ?? "").length <= 22;
  const writing = steps.flatMap((s) => elementsOf(s).filter((el) => isWriting(el) && !isLooseLabel(el)).sort((p, q) => (isNumber(p.y) && isNumber(q.y) ? p.y - q.y : 0)));

  const columns = art.length > 2 ? 2 : 1;
  const rows = Math.ceil(art.length / columns);
  const [left, wide] = writing.length ? [ART_LEFT, BOARD_WIDTH - ART_LEFT - 24] : [170, 660];
  const [cellWidth, cellHeight] = [wide / columns, 540 / rows];
  const placed = new Map<Raw, Raw>();
  art.forEach((el, i) =>
    placed.set(el, { ...el, x: left + (i % columns) * cellWidth, y: 30 + Math.floor(i / columns) * cellHeight, width: cellWidth - 8, height: cellHeight - 14 }),
  );

  const room = ART_LEFT - COLUMN_LEFT - 22;
  const sized = writing.map((el) => {
    const size = Math.min(isNumber(el.size) ? el.size : 28, 32);
    return { ...el, size: size * Math.min(1, room / Math.max(1, writtenWidth({ ...el, size }))) };
  });
  const shrink = Math.min(1, 530 / Math.max(1, sized.reduce((h, el) => h + lineHeight(el), 0)));
  let y = 32;
  writing.forEach((el, i) => {
    const size = Math.max(12, Math.round(sized[i].size * shrink * 10) / 10);
    const height = lineHeight({ ...el, size });
    placed.set(el, { ...el, x: COLUMN_LEFT, y: Math.round((y + height * 0.72) * 10) / 10, size });
    y += height;
  });
  // A step that held only shapes the art replaces has nothing left to show.
  return steps
    .filter((s) => !elementsOf(s).length || elementsOf(s).some((el) => placed.has(el)))
    .map((s) => (isObject(s) ? { ...s, elements: elementsOf(s).flatMap((el) => placed.get(el) ?? []) } : s));
}

/** Space a line of writing needs below it, in board units. */
function lineHeight(el: Raw): number {
  const size = isNumber(el.size) ? el.size : 28;
  const tall = el.type === "math" && /\\(frac|sum|int|begin)/.test(String(el.latex));
  return size * (tall ? 2.1 : 1.45);
}

/** Shapes whose proportions matter: a board with these is never stretched. */
const FIGURES = new Set(["circle", "path", "point", "axes"]);

/**
 * Lines of working written too close together overlap. Stretches the board downwards just enough between such
 * lines; boxes and arrows around them move along, so they still point at the right line.
 */
function spaceOutLines(elements: Raw[]): (y: number) => number {
  const same = (y: number) => y;
  if (elements.some((el) => FIGURES.has(String(el.type)))) return same;
  const lines = elements.filter((el) => (el.type === "text" || el.type === "math") && isNumber(el.x) && isNumber(el.y)) as (Raw & { x: number; y: number })[];
  const gaps: { from: number; to: number; factor: number }[] = [];
  for (const a of lines) {
    const below = lines.filter((b) => Math.abs(b.x - a.x) < 40 && b.y > a.y + 4).sort((p, q) => p.y - q.y)[0];
    if (!below) continue;
    const need = Math.max(lineHeight(a), lineHeight(below));
    if (below.y - a.y < need) gaps.push({ from: a.y, to: below.y, factor: need / (below.y - a.y) });
  }
  if (!gaps.length) return same;
  const edges = [...new Set([0, ...gaps.flatMap((g) => [g.from, g.to])])].sort((p, q) => p - q);
  return (y) => {
    let out = 0;
    for (let i = 0; i < edges.length; i++) {
      const start = edges[i];
      if (y <= start) break;
      const end = Math.min(y, edges[i + 1] ?? y);
      const factor = Math.max(1, ...gaps.filter((g) => g.from <= start && g.to > start).map((g) => g.factor));
      out += (end - start) * factor;
    }
    return Math.round(out * 10) / 10;
  };
}

function pairsOf(el: Raw): [number, number][] {
  const pairs = [...PAIR_KEYS.map((k) => el[k]), ...(Array.isArray(el.points) ? el.points : [])];
  return pairs.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(isNumber));
}

function farthest(el: Raw): [number, number] {
  const size = (key: string) => (isNumber(el[key]) ? (el[key] as number) : 0);
  const isRect = el.type === "rect";
  const xs = [...X_KEYS.map(size).map((x) => x + (isRect ? size("width") : 0)), ...pairsOf(el).map((p) => p[0])];
  const ys = [...Y_KEYS.map(size).map((y) => y + (isRect ? size("height") : 0)), ...pairsOf(el).map((p) => p[1])];
  return [Math.max(...xs), Math.max(...ys)];
}

/**
 * Repairs the slips models make most: numbers wrapped in lists, lines of writing on top of each other, and working
 * that runs off the bottom or right edge, where the whole board is zoomed out to fit. A good board is left as it is.
 */
function repairSteps(steps: unknown): unknown {
  if (!Array.isArray(steps)) return steps;
  const mapElements = (list: unknown[], change: (el: unknown) => unknown) =>
    list.map((s) => (isObject(s) && Array.isArray(s.elements) ? { ...s, elements: s.elements.map(change) } : s));
  const unwrapped = mapElements(steps, unwrapValues);
  if (unwrapped.some((s) => elementsOf(s).some(isArt))) return arrangeBesideArt(unwrapped);
  const spaced = spaceOutLines(unwrapped.flatMap((s) => (isObject(s) && Array.isArray(s.elements) ? s.elements.filter(isObject) : [])));
  const moveDown = (p: unknown) => (Array.isArray(p) && isNumber(p[1]) ? [p[0], spaced(p[1])] : p);
  const tidy = mapElements(unwrapped, (el) => {
    if (!isObject(el)) return el;
    const out: Raw = { ...el };
    if (isNumber(el.y)) out.y = spaced(el.y);
    if (isNumber(el.y) && isNumber(el.height)) out.height = Math.round((spaced(el.y + el.height) - spaced(el.y)) * 10) / 10;
    for (const key of PAIR_KEYS) if (key in out) out[key] = moveDown(out[key]);
    return out;
  });
  const elements = tidy.flatMap((s) => (isObject(s) && Array.isArray(s.elements) ? s.elements.filter(isObject) : []));
  const ends = elements.map(farthest);
  const right = Math.max(0, ...ends.map((e) => e[0]));
  const bottom = Math.max(0, ...ends.map((e) => e[1]));
  const zoom = Math.min(right > BOARD_WIDTH ? (BOARD_WIDTH - MARGIN) / right : 1, bottom > BOARD_HEIGHT ? (BOARD_HEIGHT - MARGIN) / bottom : 1);
  if (zoom === 1 || zoom < SMALLEST_ZOOM) return tidy;

  const scale = (v: unknown) => (isNumber(v) ? Math.round(v * zoom * 10) / 10 : v);
  const scalePair = (p: unknown) => (Array.isArray(p) ? p.map(scale) : p);
  const fit = (el: unknown) => {
    if (!isObject(el)) return el;
    const out: Raw = { ...el };
    for (const key of [...X_KEYS, ...Y_KEYS, ...LENGTH_KEYS]) if (key in out) out[key] = scale(out[key]);
    for (const key of PAIR_KEYS) if (key in out) out[key] = scalePair(out[key]);
    if (Array.isArray(out.points)) out.points = out.points.map(scalePair);
    if (el.type === "text" || el.type === "math") out.size = Math.max(12, isNumber(out.size) ? out.size : 28 * zoom);
    return out;
  };
  return mapElements(tidy, fit);
}

/** The labels on figures follow the student's language; mixed Hindi-English and Bengali-English use English terms. */
export function inLanguage(board: Board, language: string | undefined): Board {
  const spoken = language === "hindi" || language === "bengali" ? language : "english";
  return { ...board, steps: board.steps.map((s) => ({ ...s, elements: s.elements.map((e) => (e.type === "figure" ? { ...e, language: spoken } : e)) })) };
}

/** What the teachers are offered: everything but `axes`, which older boards used for graphs placed by hand. */
const OfferedElement = z.discriminatedUnion("type", [TextEl, MathEl, LineEl, RectEl, CircleEl, PathEl, PointEl, GraphSpec, FigureSpec]);
export const WHITEBOARD_TOOL_SCHEMA = z.toJSONSchema(
  Board.extend({ steps: z.array(BoardStep.extend({ elements: z.array(OfferedElement).max(30) })).min(1).max(12) }),
  { io: "input", target: "draft-2020-12" },
) as Record<string, unknown>;

/** A drawing may lose up to this share of its shapes; more than that and it is sent back to be redrawn. */
const DROPPABLE = 0.2;

/**
 * Validates model output before it reaches the student. A few bad shapes in a large drawing are left out and listed
 * in `dropped`; anything worse is returned as a readable error for Akash Master.
 */
export function validateBoard(input: unknown): { ok: true; board: Board; dropped: string[] } | { ok: false; error: string } {
  const candidate = isObject(input) ? { ...input, steps: repairSteps(input.steps) } : input;
  const parsed = Board.safeParse(candidate);
  if (parsed.success) return { ok: true, board: parsed.data, dropped: [] };

  const issues = parsed.error.issues;
  const bad = new Map<string, string>();
  for (const { path, message } of issues) if (path[0] === "steps" && path[2] === "elements" && path.length > 3) bad.set(`${String(path[1])}.${String(path[3])}`, message);
  const onlyShapes = issues.every((i) => i.path[0] === "steps" && i.path[2] === "elements" && i.path.length > 3);
  if (onlyShapes && isObject(candidate)) {
    const steps = candidate.steps as { elements: unknown[] }[];
    const total = steps.reduce((n, s) => n + s.elements.length, 0);
    if (bad.size <= total * DROPPABLE) {
      const dropped = [...bad].map(([at, message]) => {
        const [s, e] = at.split(".").map(Number);
        const el = steps[s].elements[e];
        return `step ${s + 1}, ${isObject(el) && typeof el.type === "string" ? el.type : "shape"}: ${message}`;
      });
      const kept = Board.safeParse({ ...candidate, steps: steps.map((step, s) => ({ ...step, elements: step.elements.filter((_, e) => !bad.has(`${s}.${e}`)) })) });
      if (kept.success) return { ok: true, board: kept.data, dropped };
    }
  }
  const list = issues
    .slice(0, 8)
    .map((i) => `${i.path.join(".") || "(board)"}: ${i.message}`)
    .join("; ");
  return { ok: false, error: `Invalid board, nothing was shown to the student. Fix and draw again. ${list}` };
}

export const WHITEBOARD_TOOL_DESCRIPTION = `Draw on the classroom chalkboard beside the chat. The student sees it step by step with a chalk animation.
Coordinate space is fixed: x 0-${BOARD_WIDTH} (left to right), y 0-${BOARD_HEIGHT} (top to bottom). Keep a 30px margin.
Everything from all steps shares the one board, so plan the space: one column holds about 10 lines of size 28 (50px apart, y from 60 to 560). For longer working start a second column at x 520. Coordinates are plain numbers, never lists, except the [x, y] pairs in from, to, origin and points.
Give 1-12 steps; each step adds up to 30 elements on top of the previous steps and has a short caption.
Element types: text (words only, shown exactly as written), math (any formula or equation, as LaTeX without $ delimiters), line, arrow, rect, circle, path (points; smooth for curves), point (labelled dot), and two that the app draws exactly for you: graph and figure.
When they ask for a graph or a picture, draw it, don't only write about it.
figure: an accurate, fully labelled diagram. ALWAYS use it instead of drawing by hand when one fits, as the FIRST element of step 1:
- {"type":"figure","name":"refraction","angle":45,"fromMedium":"air","toMedium":"glass"} and {"type":"figure","name":"reflection","angle":40}
- {"type":"figure","name":"convex_lens","objectDistance":30,"focalLength":10}, also concave_lens
- {"type":"figure","name":"series_circuit","resistors":[4,6],"voltage":12}, also parallel_circuit (up to 3 resistors; use it for Ohm's law too)
- {"type":"figure","name":"triangle","sides":[9,12,15],"labels":["9 cm","12 cm","?"]} where sides are AB, BC, CA, so a right angle at B has CA as the hypotenuse
- {"type":"figure","name":"number_line","min":-5,"max":5,"marks":[-3,2]}
- {"type":"figure","name":"human_eye"}, also plant_cell, animal_cell
- {"type":"figure","name":"atom","symbol":"Na","protons":11,"neutrons":12}
graph: only for the graph of a function or equation, also the FIRST element of step 1: {"type":"graph","expression":"x^2 - 4","xMin":-4,"xMax":4,"points":[{"x":0,"y":-4,"label":"(0, -4)"}]}
Beside a figure or graph, add only text and math lines, at most 9 short ones of under 30 characters. The app places them down the left and labels the figure itself, so never label it yourself.
For any other picture draw by hand: every part the student needs to see, each label right beside its part and never on top of another. There is no arc type: mark an angle with a short smooth path.
Chalk colours carry meaning: white = normal, yellow = notice this, blue = given/known, green = correct/result, pink or orange = warning or final answer.
Use large, readable sizes (text 24-36). Do not crowd: a phone shows the board about 330px wide.`;

/**
 * Live drawing: build a displayable board from a partially streamed tool input.
 * Only elements that are complete (not the one still being written) and individually valid are kept,
 * so the student never sees a half-written label or a malformed shape. The final board is still
 * validated as a whole before it replaces the live one.
 */
export function liveBoardFromPartial(partial: unknown): Board | null {
  if (!partial || typeof partial !== "object") return null;
  const p = partial as { title?: unknown; steps?: unknown };
  const received = Array.isArray(p.steps) ? p.steps : [];
  // The last element of the step being written may still be incomplete.
  const finished = received.map((raw, s) =>
    isObject(raw) ? { ...raw, elements: Array.isArray(raw.elements) ? raw.elements.slice(0, s === received.length - 1 ? -1 : undefined) : [] } : raw,
  );
  const rawSteps = repairSteps(finished) as unknown[];
  const steps: BoardStep[] = [];
  rawSteps.forEach((raw, s) => {
    if (!isObject(raw)) return;
    const r = raw as { caption?: unknown; elements: unknown[] };
    const isLastStep = s === rawSteps.length - 1;
    const complete = r.elements;
    const elements: BoardElement[] = [];
    for (const el of complete.slice(0, 30)) {
      const ok = BoardElement.safeParse(el);
      if (ok.success) elements.push(ok.data);
    }
    const caption = typeof r.caption === "string" && r.caption.trim() ? r.caption.slice(0, 300) : "Akash Master is drawing...";
    if (elements.length || !isLastStep) steps.push({ caption, elements });
  });
  if (steps.length === 0) return null;
  const title = typeof p.title === "string" && p.title.trim() ? p.title.slice(0, 120) : "Drawing...";
  return { title, steps: steps.slice(0, 12) };
}

export function countElements(board: Board | null): number {
  return board ? board.steps.reduce((n, s) => n + s.elements.length, 0) : 0;
}
