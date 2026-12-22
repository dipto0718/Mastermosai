/**
 * Accurate ready-made diagrams. The teacher names a figure and its values; the app works out the geometry and draws
 * it, so a light ray bends by the right angle and labels sit where they belong. Drawn in a 480 x 450 space.
 */

export const FIGURE_NAMES = [
  "refraction",
  "reflection",
  "convex_lens",
  "concave_lens",
  "series_circuit",
  "parallel_circuit",
  "triangle",
  "number_line",
  "human_eye",
  "plant_cell",
  "animal_cell",
  "atom",
] as const;
export type FigureName = (typeof FIGURE_NAMES)[number];
export const MEDIA = ["air", "water", "glass", "diamond"] as const;
export type Medium = (typeof MEDIA)[number];
export type FigureLanguage = "english" | "hindi" | "bengali";

export type FigureSpec = {
  name: FigureName;
  language: FigureLanguage;
  angle?: number;
  fromMedium?: Medium;
  toMedium?: Medium;
  objectDistance?: number;
  focalLength?: number;
  resistors?: number[];
  voltage?: number;
  sides?: number[];
  labels?: string[];
  min?: number;
  max?: number;
  marks?: number[];
  symbol?: string;
  protons?: number;
  neutrons?: number;
};

type Colour = "white" | "yellow" | "blue" | "pink" | "green" | "orange";
type P = [number, number];
export type Primitive =
  | { type: "text"; x: number; y: number; text: string; size: number; color: Colour }
  | { type: "line" | "arrow"; from: P; to: P; color: Colour; dashed: boolean }
  | { type: "circle"; cx: number; cy: number; r: number; color: Colour }
  | { type: "path"; points: P[]; smooth: boolean; closed: boolean; color: Colour }
  | { type: "point"; x: number; y: number; label: string; color: Colour };

export const FIGURE_WIDTH = 480;
export const FIGURE_HEIGHT = 450;

/** Standard school terms: English, Hindi, Bengali. */
const TERMS = {
  air: ["Air", "वायु", "বায়ু"],
  water: ["Water", "जल", "জল"],
  glass: ["Glass", "काँच", "কাচ"],
  diamond: ["Diamond", "हीरा", "হীরা"],
  incident: ["Incident ray", "आपतित किरण", "আপতিত রশ্মি"],
  refracted: ["Refracted ray", "अपवर्तित किरण", "প্রতিসৃত রশ্মি"],
  reflected: ["Reflected ray", "परावर्तित किरण", "প্রতিফলিত রশ্মি"],
  normal: ["Normal", "अभिलंब", "অভিলম্ব"],
  mirror: ["Mirror", "दर्पण", "দর্পণ"],
  tir: ["Total internal reflection", "पूर्ण आंतरिक परावर्तन", "অভ্যন্তরীণ পূর্ণ প্রতিফলন"],
  object: ["Object", "वस्तु", "বস্তু"],
  image: ["Image", "प्रतिबिंब", "প্রতিবিম্ব"],
  infinity: ["Image at infinity", "प्रतिबिंब अनंत पर", "প্রতিবিম্ব অসীমে"],
  convex: ["Convex lens", "उत्तल लेंस", "উত্তল লেন্স"],
  concave: ["Concave lens", "अवतल लेंस", "অবতল লেন্স"],
  battery: ["Battery", "बैटरी", "ব্যাটারি"],
  cornea: ["Cornea", "कॉर्निया", "কর্নিয়া"],
  pupil: ["Pupil", "पुतली", "তারারন্ধ্র"],
  iris: ["Iris", "आइरिस", "আইরিস"],
  lens: ["Lens", "लेंस", "লেন্স"],
  ciliary: ["Ciliary muscles", "पक्ष्माभी पेशियाँ", "সিলিয়ারি পেশি"],
  retina: ["Retina", "रेटिना", "রেটিনা"],
  opticNerve: ["Optic nerve", "दृक् तंत्रिका", "অপটিক স্নায়ু"],
  vitreous: ["Vitreous humour", "काचाभ द्रव", "ভিট্রিয়াস হিউমর"],
  aqueous: ["Aqueous humour", "नेत्रोद", "অ্যাকুয়াস হিউমর"],
  cellWall: ["Cell wall", "कोशिका भित्ति", "কোষপ্রাচীর"],
  membrane: ["Cell membrane", "कोशिका झिल्ली", "কোষপর্দা"],
  nucleus: ["Nucleus", "केंद्रक", "নিউক্লিয়াস"],
  atomNucleus: ["Nucleus", "नाभिक", "নিউক্লিয়াস"],
  cytoplasm: ["Cytoplasm", "कोशिकाद्रव्य", "সাইটোপ্লাজম"],
  vacuole: ["Vacuole", "रसधानी", "ভ্যাকুওল"],
  chloroplast: ["Chloroplast", "हरितलवक", "ক্লোরোপ্লাস্ট"],
  mitochondrion: ["Mitochondrion", "माइटोकॉन्ड्रिया", "মাইটোকনড্রিয়া"],
  electron: ["Electron", "इलेक्ट्रॉन", "ইলেকট্রন"],
} as const;
const LANGUAGE_INDEX: Record<FigureLanguage, 0 | 1 | 2> = { english: 0, hindi: 1, bengali: 2 };
type Say = (term: keyof typeof TERMS) => string;

const text = (x: number, y: number, t: string, color: Colour = "white", size = 20): Primitive => ({ type: "text", x, y, text: t, size, color });
const line = (from: P, to: P, color: Colour = "white", dashed = false): Primitive => ({ type: "line", from, to, color, dashed });
const arrow = (from: P, to: P, color: Colour = "white"): Primitive => ({ type: "arrow", from, to, color, dashed: false });
const circle = (cx: number, cy: number, r: number, color: Colour = "white"): Primitive => ({ type: "circle", cx, cy, r, color });
const path = (points: P[], color: Colour = "white", closed = false, smooth = true): Primitive => ({ type: "path", points, smooth, closed, color });
const dot = (x: number, y: number, label = "", color: Colour = "white"): Primitive => ({ type: "point", x, y, label, color });
const ellipse = (cx: number, cy: number, rx: number, ry: number, color: Colour = "white"): Primitive =>
  path(Array.from({ length: 12 }, (_, i): P => [cx + rx * Math.cos((i * Math.PI) / 6), cy + ry * Math.sin((i * Math.PI) / 6)]), color, true);

const RAD = Math.PI / 180;
const tidy = (n: number) => String(Number(n.toFixed(Math.abs(n) >= 100 ? 0 : 2)));
/** A ray with its arrowhead part-way along, as in textbooks. */
const ray = (from: P, to: P, color: Colour = "yellow"): Primitive[] => [arrow(from, [from[0] + (to[0] - from[0]) * 0.55, from[1] + (to[1] - from[1]) * 0.55], color), line(from, to, color)];
/** An angle mark at `at`, from one direction to another, in degrees measured clockwise from straight up. */
const angleMark = (at: P, r: number, a: number, b: number, color: Colour): Primitive =>
  path(Array.from({ length: 7 }, (_, i): P => [at[0] + r * Math.sin((a + ((b - a) * i) / 6) * RAD), at[1] - r * Math.cos((a + ((b - a) * i) / 6) * RAD)]), color);

export const REFRACTIVE_INDEX: Record<Medium, number> = { air: 1, water: 1.33, glass: 1.5, diamond: 2.42 };

/** The angle of refraction in degrees, or null for total internal reflection. */
export function refractionAngle(i: number, from: Medium, to: Medium): number | null {
  const s = (REFRACTIVE_INDEX[from] / REFRACTIVE_INDEX[to]) * Math.sin(i * RAD);
  return s >= 1 ? null : Math.asin(s) / RAD;
}

function refraction(f: FigureSpec, say: Say): Primitive[] {
  const i = f.angle ?? 45;
  const from = f.fromMedium ?? "air";
  const to = f.toMedium ?? (from === "air" ? "glass" : "air");
  const r = refractionAngle(i, from, to);
  const o: P = [225, 225];
  const start: P = [o[0] - 190 * Math.sin(i * RAD), o[1] - 190 * Math.cos(i * RAD)];
  const out = r === null ? i : r;
  const end: P = [o[0] + 190 * Math.sin(out * RAD), o[1] + (r === null ? -190 : 190) * Math.cos(out * RAD)];
  const mark = (deg: number, radius: number): P => [o[0] + radius * Math.sin(deg * RAD) - 4, o[1] - radius * Math.cos(deg * RAD) + 6];
  const label = say("refracted");
  const labelX = Math.min(end[0] + 8, 476 - label.length * 10);
  const medium = (m: Medium) => `${say(m)} (n = ${REFRACTIVE_INDEX[m]})`;
  return [
    line([10, 225], [440, 225], "blue"),
    text(10, 213, medium(from), "blue", 18),
    text(10, 249, medium(to), "blue", 18),
    line([225, 25], [225, 425], "white", true),
    text(233, 38, say("normal"), "white", 18),
    ...ray(start, o),
    text(Math.max(4, start[0] - 70), start[1] - 12, say("incident")),
    ...ray(o, end, "green"),
    r === null ? text(250, Math.max(62, end[1] - 14), say("reflected"), "green") : text(labelX, labelX < end[0] + 8 ? end[1] + 28 : end[1] + 6, label, "green"),
    ...(r === null ? [] : [line(o, [o[0] + 130 * Math.sin(i * RAD), o[1] + 130 * Math.cos(i * RAD)], "white", true)]),
    angleMark(o, 46, -i, 0, "pink"),
    text(...mark(-i / 2, 66), "i", "pink", 22),
    r === null ? angleMark(o, 46, 0, i, "pink") : angleMark(o, 58, 180, 180 - r, "pink"),
    text(...mark(r === null ? i / 2 : 180 - r / 2, r === null ? 66 : 80), "r", "pink", 22),
    text(330, 285, `i = ${tidy(i)}°`, "pink"),
    text(330, 311, r === null ? "r = i" : `r = ${tidy(Math.round(r * 10) / 10)}°`, "pink"),
    ...(r === null ? [text(230, 350, say("tir"), "orange", 18)] : []),
    dot(...o),
  ];
}

function reflection(f: FigureSpec, say: Say): Primitive[] {
  const i = f.angle ?? 40;
  const o: P = [225, 330];
  const reach = (side: -1 | 1): P => [o[0] + side * 230 * Math.sin(i * RAD), o[1] - 230 * Math.cos(i * RAD)];
  return [
    line([40, 330], [410, 330], "blue"),
    ...Array.from({ length: 13 }, (_, k) => line([55 + k * 28, 330], [40 + k * 28, 346], "blue")),
    text(350, 372, say("mirror"), "blue"),
    line([225, 330], [225, 60], "white", true),
    text(233, 66, say("normal"), "white", 18),
    ...ray(reach(-1), o),
    text(Math.max(4, reach(-1)[0] - 50), reach(-1)[1] - 12, say("incident")),
    ...ray(o, reach(1), "green"),
    text(Math.min(330, reach(1)[0] - 30), reach(1)[1] - 12, say("reflected"), "green"),
    angleMark(o, 55, -i, 0, "pink"),
    text(o[0] - 74 * Math.sin((i / 2) * RAD) - 4, o[1] - 74 * Math.cos((i / 2) * RAD) + 4, "i", "pink", 22),
    angleMark(o, 65, 0, i, "pink"),
    text(o[0] + 84 * Math.sin((i / 2) * RAD) - 4, o[1] - 84 * Math.cos((i / 2) * RAD) + 4, "r", "pink", 22),
    text(150, 410, `i = r = ${tidy(i)}°`, "pink", 24),
    dot(...o),
  ];
}

/** Image position for a thin lens, in the same unit as the inputs. Positive: real, on the far side. */
export function lensImage(objectDistance: number, focalLength: number, convex: boolean): number {
  const f = convex ? focalLength : -focalLength;
  return 1 / (1 / f - 1 / objectDistance);
}

function lens(f: FigureSpec, say: Say): Primitive[] {
  const convex = f.name === "convex_lens";
  const focal = f.focalLength ?? 10;
  const u = f.objectDistance ?? focal * (convex ? 2.5 : 2);
  const v = lensImage(u, focal, convex);
  const atInfinity = !Number.isFinite(v) || Math.abs(v) > 12 * focal;
  const [cx, axis] = [235, 220];
  const scale = 205 / Math.max(u, focal * 1.15, atInfinity ? 0 : Math.abs(v));
  const magnify = atInfinity ? 1 : Math.abs(v / u);
  const h = Math.min(70, 120 / Math.max(1, magnify));
  const X = (d: number) => cx + d * scale;
  const tip: P = [X(-u), axis - h];
  const hit: P = [cx, axis - h];
  const imageTip: P = [X(v), axis + (h * v) / u];
  /** Follows a line from `a` through `b` until it leaves the drawing. */
  const beyond = (a: P, b: P): P => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const steps = [(470 - b[0]) / dx, dy > 0 ? (400 - b[1]) / dy : dy < 0 ? (30 - b[1]) / dy : Infinity].filter((t) => t > 0);
    const t = Math.min(...steps);
    return [b[0] + dx * t, b[1] + dy * t];
  };
  const bent: P = convex ? [X(focal), axis] : [cx + (cx - X(-focal)), axis - 2 * h];
  const real = v > 0 && !atInfinity;
  const shape = convex
    ? [path([[cx, 80], [cx + 16, 150], [cx + 20, 220], [cx + 16, 290], [cx, 360], [cx - 16, 290], [cx - 20, 220], [cx - 16, 150]], "blue", true)]
    : [
        path([[cx - 24, 80], [cx - 10, 150], [cx - 6, 220], [cx - 10, 290], [cx - 24, 360]], "blue"),
        path([[cx + 24, 80], [cx + 10, 150], [cx + 6, 220], [cx + 10, 290], [cx + 24, 360]], "blue"),
        line([cx - 24, 80], [cx + 24, 80], "blue"),
        line([cx - 24, 360], [cx + 24, 360], "blue"),
      ];
  return [
    line([10, axis], [470, axis]),
    ...shape,
    text(cx - 45, 66, say(convex ? "convex" : "concave"), "blue"),
    ...[-1, 1].flatMap((s) => [dot(X(s * focal), axis), text(X(s * focal) - 5, axis + 26, "F", "white", 20)]),
    arrow([tip[0], axis], tip, "green"),
    text(Math.max(2, tip[0] - 24), axis + 50, say("object"), "green", 18),
    ...ray(tip, hit),
    ...(real ? [line(hit, imageTip, "yellow"), ...ray(tip, [cx, axis]), line([cx, axis], imageTip, "yellow")] : [line(hit, beyond(hit, bent), "yellow"), ...ray(tip, [cx, axis]), line([cx, axis], beyond(tip, [cx, axis]), "yellow")]),
    ...(atInfinity
      ? [text(300, 400, say("infinity"), "pink")]
      : [
          ...(real ? [] : [line(hit, imageTip, "yellow", true), ...(convex ? [line(tip, imageTip, "yellow", true)] : [])]),
          arrow([imageTip[0], axis], imageTip, "pink"),
          v > 0
            ? text(Math.min(400, imageTip[0] + 6), imageTip[1] + 22, say("image"), "pink", 18)
            : text(Math.max(2, imageTip[0] - 20), axis + (Math.abs(imageTip[0] - tip[0]) > 75 ? 50 : 74), say("image"), "pink", 18),
        ]),
    // Plain distances: the signs depend on the convention the student's book uses.
    text(10, 425, `|u| = ${tidy(u)}, |f| = ${tidy(focal)}${atInfinity ? "" : `, |v| = ${tidy(Math.abs(v))}`}`, "pink"),
  ];
}

const zigzag = (from: P, to: P): Primitive => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const len = Math.hypot(dx, dy);
  const [nx, ny] = [(-dy / len) * 9, (dx / len) * 9];
  const pts: P[] = [from];
  for (let k = 0; k < 6; k++) {
    const t = (k + 0.5) / 6;
    const side = k % 2 ? -1 : 1;
    pts.push([from[0] + dx * t + nx * side, from[1] + dy * t + ny * side]);
  }
  return path([...pts, to], "yellow", false, false);
};

export function totalResistance(resistors: number[], parallel: boolean): number {
  return parallel ? 1 / resistors.reduce((s, r) => s + 1 / r, 0) : resistors.reduce((s, r) => s + r, 0);
}

function circuit(f: FigureSpec, say: Say): Primitive[] {
  const parallel = f.name === "parallel_circuit";
  const rs = (f.resistors?.length ? f.resistors : [4, 6]).slice(0, 3);
  const total = totalResistance(rs, parallel);
  const [left, right, top, bottom] = [60, parallel ? 110 + rs.length * 105 - 25 : 420, 90, 330];
  const names = rs.map((_, k) => `R${k + 1}`);
  const battery: Primitive[] = [
    line([left, bottom], [left, 218]),
    line([left, 202], [left, top]),
    line([left - 24, 202], [left + 24, 202], "blue"),
    line([left - 12, 218], [left + 12, 218], "blue"),
    text(left + 28, 198, "+", "blue", 24),
    text(left + 28, 232, "−", "blue", 24),
    text(4, 372, f.voltage ? `${say("battery")} ${tidy(f.voltage)} V` : say("battery"), "blue", 19),
    arrow([left, 170], [left, 125], "green"),
    text(left + 10, 148, "I", "green", 22),
  ];
  const branches: Primitive[] = parallel
    ? [
        line([left, top], [right, top]),
        line([left, bottom], [right, bottom]),
        ...rs.flatMap((r, k) => {
          const x = right - (rs.length - 1 - k) * 105;
          return [line([x, top], [x, 175]), zigzag([x, 175], [x, 245]), line([x, 245], [x, bottom]), text(x + 14, 205, names[k], "yellow", 19), text(x + 14, 229, `${tidy(r)} Ω`, "yellow", 19)];
        }),
      ]
    : [
        ...rs.flatMap((r, k) => {
          const step = (right - left) / rs.length;
          const mid = left + step * (k + 0.5);
          return [line([left + step * k, top], [mid - 35, top]), zigzag([mid - 35, top], [mid + 35, top]), line([mid + 35, top], [left + step * (k + 1), top]), text(mid - 42, top - 22, `${names[k]} = ${tidy(r)} Ω`, "yellow", 19)];
        }),
        line([right, top], [right, bottom]),
        line([right, bottom], [left, bottom]),
      ];
  const sum = parallel ? `1/R = ${names.map((n) => `1/${n}`).join(" + ")}` : `R = ${names.join(" + ")}`;
  return [...battery, ...branches, text(150, 372, sum, "pink", 21), text(150, 402, `R = ${tidy(total)} Ω`, "pink", 24), ...(f.voltage ? [text(150, 434, `I = V/R = ${tidy(f.voltage / total)} A`, "green", 22)] : [])];
}

/** Side lengths are given as AB, BC, CA. */
export function isTriangle(sides: number[] | undefined): sides is [number, number, number] {
  if (sides?.length !== 3 || sides.some((s) => !(s > 0))) return false;
  const [a, b, c] = [...sides].sort((p, q) => p - q);
  return a + b > c;
}

function triangle(f: FigureSpec): Primitive[] {
  const [ab, bc, ca] = isTriangle(f.sides) ? f.sides : [3, 4, 5];
  const ax = (ab * ab + bc * bc - ca * ca) / (2 * bc);
  const ay = Math.sqrt(Math.max(0, ab * ab - ax * ax));
  const [minX, maxX] = [Math.min(0, ax), Math.max(bc, ax)];
  const s = Math.min(330 / (maxX - minX), 290 / ay);
  const at = (x: number, y: number): P => [75 + (x - minX) * s, 375 - y * s];
  const corners: Record<"A" | "B" | "C", P> = { A: at(ax, ay), B: at(0, 0), C: at(bc, 0) };
  const centre: P = [(corners.A[0] + corners.B[0] + corners.C[0]) / 3, (corners.A[1] + corners.B[1] + corners.C[1]) / 3];
  const outward = (p: P, by: number): P => {
    const d = Math.hypot(p[0] - centre[0], p[1] - centre[1]) || 1;
    return [p[0] + ((p[0] - centre[0]) / d) * by, p[1] + ((p[1] - centre[1]) / d) * by];
  };
  const sideLabel = (p: P, q: P, t: string): Primitive => {
    const mid: P = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const [nx, ny] = [-(q[1] - p[1]), q[0] - p[0]];
    const n = Math.hypot(nx, ny);
    const away = nx * (mid[0] - centre[0]) + ny * (mid[1] - centre[1]) >= 0 ? 1 : -1;
    const half = t.length * 6.4;
    const gap = 16 + (Math.abs(nx) / n) * half;
    return text(mid[0] + ((nx * away) / n) * gap - half, mid[1] + ((ny * away) / n) * gap + 8, t, "yellow", 23);
  };
  const names = f.labels?.length === 3 ? f.labels : [ab, bc, ca].map(tidy);
  const square = (c: P, p: P, q: P): Primitive => {
    const unit = (t: P): P => [((t[0] - c[0]) / Math.hypot(t[0] - c[0], t[1] - c[1])) * 20, ((t[1] - c[1]) / Math.hypot(t[0] - c[0], t[1] - c[1])) * 20];
    const [u, v] = [unit(p), unit(q)];
    return path([[c[0] + u[0], c[1] + u[1]], [c[0] + u[0] + v[0], c[1] + u[1] + v[1]], [c[0] + v[0], c[1] + v[1]]], "pink", false, false);
  };
  const right = (x: number, y: number, z: number) => Math.abs(x * x + y * y - z * z) < 0.002 * z * z;
  const { A, B, C } = corners;
  return [
    path([A, B, C], "white", true, false),
    ...(Object.entries(corners) as [string, P][]).map(([n, p]) => text(outward(p, 22)[0] - 8, outward(p, 22)[1] + 8, n, "blue", 26)),
    sideLabel(A, B, names[0]),
    sideLabel(B, C, names[1]),
    sideLabel(C, A, names[2]),
    ...(right(ab, bc, ca) ? [square(B, A, C)] : right(bc, ca, ab) ? [square(C, B, A)] : right(ab, ca, bc) ? [square(A, B, C)] : []),
  ];
}

function numberLine(f: FigureSpec): Primitive[] {
  const marks = (f.marks ?? []).slice(0, 8);
  let [min, max] = [f.min ?? Math.min(-5, ...marks), f.max ?? Math.max(5, ...marks)];
  if (!(max > min)) [min, max] = [min, min + 10];
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((k) => (max - min) / k <= 12) ?? (max - min) / 10;
  const X = (v: number) => 40 + ((v - min) / (max - min)) * 400;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(v);
  return [
    arrow([240, 225], [470, 225]),
    arrow([240, 225], [10, 225]),
    ...ticks.flatMap((v) => [line([X(v), 215], [X(v), 235]), text(X(v) - tidy(v).length * 4.5, 260, tidy(v), "white", 19)]),
    ...marks.flatMap((v, k) => [dot(X(v), 225, "", "pink"), text(X(v) - 10, k % 2 ? 160 : 190, f.labels?.[k] ?? tidy(v), "pink", 23)]),
  ];
}

/** A label with a thin line to the part it names. */
const pointer = (x: number, y: number, t: string, from: P, to: P, color: Colour = "yellow"): Primitive[] => [text(x, y, t, color, 18), line(from, to, "white", true)];

function humanEye(say: Say): Primitive[] {
  return [
    path(Array.from({ length: 21 }, (_, k): P => [180 + 140 * Math.cos((-150 + k * 15) * RAD), 225 + 140 * Math.sin((-150 + k * 15) * RAD)])),
    path([[58, 155], [26, 190], [16, 225], [26, 260], [58, 295]], "blue"),
    line([82, 125], [78, 196], "orange"),
    line([78, 254], [82, 325], "orange"),
    ellipse(106, 225, 17, 46, "blue"),
    line([108, 106], [108, 179], "green"),
    line([108, 271], [108, 344], "green"),
    path(Array.from({ length: 9 }, (_, k): P => [180 + 129 * Math.cos((-75 + k * 18.75) * RAD), 225 + 129 * Math.sin((-75 + k * 18.75) * RAD)]), "pink"),
    path([[312, 270], [345, 292], [372, 318]]),
    path([[300, 296], [330, 316], [354, 342]]),
    ...pointer(0, 70, say("pupil"), [30, 78], [78, 222]),
    ...pointer(58, 40, say("iris"), [76, 48], [80, 150]),
    ...pointer(130, 48, say("ciliary"), [150, 56], [110, 135]),
    ...pointer(345, 120, say("retina"), [341, 116], [298, 170]),
    text(150, 232, say("vitreous"), "yellow", 17),
    ...pointer(380, 320, say("opticNerve"), [378, 316], [350, 312]),
    ...pointer(0, 385, say("cornea"), [24, 368], [20, 252]),
    ...pointer(56, 420, say("aqueous"), [84, 404], [52, 258]),
    ...pointer(225, 400, say("lens"), [222, 388], [114, 258]),
  ];
}

const mitochondrion = (cx: number, cy: number): Primitive[] => [
  ellipse(cx, cy, 24, 12, "orange"),
  path([[cx - 16, cy], [cx - 9, cy - 6], [cx - 2, cy + 6], [cx + 6, cy - 6], [cx + 15, cy]], "orange", false, false),
];

function plantCell(say: Say): Primitive[] {
  return [
    path([[20, 50], [320, 50], [320, 370], [20, 370]], "white", true, false),
    path([[32, 62], [308, 62], [308, 358], [32, 358]], "blue", true, false),
    path([[85, 120], [160, 100], [225, 125], [232, 200], [215, 265], [150, 280], [85, 255], [72, 185]], "blue", true),
    circle(258, 312, 32, "pink"),
    circle(258, 312, 9, "pink"),
    ...[[70, 90], [270, 95], [275, 215], [65, 310]].map(([x, y]) => ellipse(x, y, 22, 12, "green")),
    ...mitochondrion(150, 325),
    ...pointer(350, 70, say("cellWall"), [346, 65], [322, 62]),
    ...pointer(350, 122, say("membrane"), [346, 117], [310, 135]),
    ...pointer(350, 174, say("vacuole"), [346, 169], [232, 190]),
    ...pointer(350, 226, say("chloroplast"), [346, 220], [298, 216]),
    ...pointer(350, 320, say("nucleus"), [346, 314], [291, 312]),
    ...pointer(130, 420, say("mitochondrion"), [165, 403], [154, 338]),
    ...pointer(10, 420, say("cytoplasm"), [50, 403], [100, 340]),
  ];
}

function animalCell(say: Say): Primitive[] {
  return [
    path([[170, 50], [265, 70], [318, 145], [315, 245], [262, 335], [165, 365], [75, 335], [24, 250], [28, 145], [85, 72]], "blue", true),
    circle(165, 205, 48, "pink"),
    circle(165, 205, 14, "pink"),
    ...mitochondrion(250, 135),
    ...mitochondrion(90, 270),
    circle(240, 275, 14, "blue"),
    circle(90, 140, 11, "blue"),
    ...pointer(350, 90, say("membrane"), [346, 85], [290, 98]),
    ...pointer(350, 150, say("mitochondrion"), [346, 144], [276, 136]),
    ...pointer(350, 215, say("nucleus"), [346, 209], [215, 205]),
    ...pointer(350, 290, say("vacuole"), [346, 284], [256, 276]),
    ...pointer(130, 420, say("cytoplasm"), [160, 403], [165, 310]),
  ];
}

/** Electrons per shell for the first twenty elements, as taught at school. */
export function electronShells(electrons: number): number[] {
  const shells: number[] = [];
  let left = electrons;
  for (const room of [2, 8, 8, 2]) {
    if (left <= 0) break;
    shells.push(Math.min(room, left));
    left -= room;
  }
  return shells;
}

function atom(f: FigureSpec, say: Say): Primitive[] {
  const protons = Math.round(f.protons ?? 6);
  const shells = electronShells(protons);
  const [cx, cy] = [190, 215];
  const first = 72;
  const gap = shells.length > 1 ? Math.min(45, 115 / (shells.length - 1)) : 0;
  const outer = first + gap * (shells.length - 1);
  return [
    circle(cx, cy, 36, "pink"),
    text(cx - 26, cy - 2, `${protons} p⁺`, "pink", 20),
    text(cx - 26, cy + 20, `${Math.round(f.neutrons ?? protons)} n⁰`, "pink", 20),
    ...shells.flatMap((n, k) => {
      const r = first + gap * k;
      return [circle(cx, cy, r, "blue"), ...Array.from({ length: n }, (_, e) => dot(cx + r * Math.cos((e / n) * 2 * Math.PI - Math.PI / 2 + k * 0.4), cy + r * Math.sin((e / n) * 2 * Math.PI - Math.PI / 2 + k * 0.4), "", "yellow"))];
    }),
    ...pointer(390, 205, say("atomNucleus"), [386, 200], [cx + 38, cy - 4], "pink"),
    ...pointer(390, 120, say("electron"), [386, 115], [cx + outer * Math.cos(-0.6), cy + outer * Math.sin(-0.6)]),
    text(90, 440, `${f.symbol ? `${f.symbol}: ` : ""}${shells.join(", ")}`, "green", 26),
  ];
}

/** The figure as simple shapes in its own 480 x 450 space. */
export function drawFigure(f: FigureSpec): Primitive[] {
  const say: Say = (term) => TERMS[term][LANGUAGE_INDEX[f.language]];
  switch (f.name) {
    case "refraction":
      return refraction(f, say);
    case "reflection":
      return reflection(f, say);
    case "convex_lens":
    case "concave_lens":
      return lens(f, say);
    case "series_circuit":
    case "parallel_circuit":
      return circuit(f, say);
    case "triangle":
      return triangle(f);
    case "number_line":
      return numberLine(f);
    case "human_eye":
      return humanEye(say);
    case "plant_cell":
      return plantCell(say);
    case "animal_cell":
      return animalCell(say);
    case "atom":
      return atom(f, say);
  }
}

/** Moves and scales a figure's shapes into its place on the board. */
export function placeFigure(f: FigureSpec, box: { x: number; y: number; width: number; height: number }): Primitive[] {
  const k = Math.min(box.width / FIGURE_WIDTH, box.height / FIGURE_HEIGHT);
  const at = ([x, y]: P): P => [box.x + x * k, box.y + y * k];
  return drawFigure(f).map((p): Primitive => {
    switch (p.type) {
      case "text":
        return { ...p, x: at([p.x, p.y])[0], y: at([p.x, p.y])[1], size: p.size * k };
      case "point":
        return { ...p, x: at([p.x, p.y])[0], y: at([p.x, p.y])[1] };
      case "circle":
        return { ...p, cx: at([p.cx, p.cy])[0], cy: at([p.cx, p.cy])[1], r: p.r * k };
      case "path":
        return { ...p, points: p.points.map(at) };
      default:
        return { ...p, from: at(p.from), to: at(p.to) };
    }
  });
}
