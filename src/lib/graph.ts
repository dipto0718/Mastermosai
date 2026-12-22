/** Exact graphs for the board: reads an expression in x, samples it, and works out axes and scale. No `eval`. */

type Fn = (x: number) => number;

const FUNCTIONS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
};
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };

/** Turns "x^2 - 4", "y = 2sin(x)" or "(x-1)(x+2)" into a function, or null if it can't be read. */
export function parseExpression(source: string): Fn | null {
  const text = source
    .toLowerCase()
    .replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=/, "")
    .replace(/\*\*/g, "^")
    .replace(/[−–]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/π/g, "pi")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3");
  const tokens = text.match(/\d+\.?\d*|\.\d+|[a-z]+|[-+*/^()]|\S/g) ?? [];
  let at = 0;
  const fail = (): never => {
    throw new Error("unreadable");
  };

  const sum = (): Fn => {
    let left = product();
    while (tokens[at] === "+" || tokens[at] === "-") {
      const op = tokens[at++];
      const [a, b] = [left, product()];
      left = op === "+" ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return left;
  };
  const product = (): Fn => {
    let left = signed();
    for (;;) {
      const t = tokens[at];
      if (t === "*" || t === "/") {
        at++;
        const [a, b] = [left, signed()];
        left = t === "*" ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (t && /^[\d.a-z(]/.test(t)) {
        // Side by side means multiply: 2x, 3(x+1), (x-1)(x+2).
        const [a, b] = [left, power()];
        left = (x) => a(x) * b(x);
      } else return left;
    }
  };
  const signed = (): Fn => {
    if (tokens[at] === "-") {
      at++;
      const a = signed();
      return (x) => -a(x);
    }
    if (tokens[at] === "+") at++;
    return power();
  };
  const power = (): Fn => {
    const base = atom();
    if (tokens[at] !== "^") return base;
    at++;
    const exponent = signed();
    return (x) => base(x) ** exponent(x);
  };
  const atom = (): Fn => {
    const t = tokens[at++];
    if (!t) return fail();
    if (/^[\d.]/.test(t)) {
      const n = Number(t);
      return () => n;
    }
    if (t === "(") {
      const inside = sum();
      if (tokens[at++] !== ")") fail();
      return inside;
    }
    if (t === "x") return (x) => x;
    if (Object.hasOwn(CONSTANTS, t)) return () => CONSTANTS[t];
    if (Object.hasOwn(FUNCTIONS, t)) {
      const f = FUNCTIONS[t];
      const argument = power();
      return (x) => f(argument(x));
    }
    return fail();
  };

  try {
    if (!tokens.length) return null;
    const fn = sum();
    return at === tokens.length ? fn : null;
  } catch {
    return null;
  }
}

/** A round step (1, 2 or 5 times a power of ten) giving about `count` marks across the range. */
function niceStep(range: number, count: number): number {
  const rough = range / count;
  const base = 10 ** Math.floor(Math.log10(rough));
  return base * ([1, 2, 5, 10].find((m) => m * base >= rough * 0.999) ?? 10);
}

function marks(min: number, max: number, count: number): number[] {
  const step = niceStep(max - min, count);
  const out: number[] = [];
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-9; i++) if (i !== 0) out.push(Number((i * step).toPrecision(12)));
  return out;
}

export type GraphSpec = {
  x: number;
  y: number;
  width: number;
  height: number;
  expression: string;
  xMin: number;
  xMax: number;
  points: { x: number; y: number; label: string }[];
};

const SAMPLES = 300;

export function plotGraph(g: GraphSpec) {
  const fn = parseExpression(g.expression);
  if (!fn) return null;
  const samples = Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const x = g.xMin + ((g.xMax - g.xMin) * i) / SAMPLES;
    return { x, y: fn(x) };
  });

  const values = samples.map((s) => s.y).filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return null;
  let [low, high] = [values[0], values[values.length - 1]];
  // Near an asymptote (tan x, 1/x) the extremes would flatten everything else: use the bulk of the curve.
  const [q1, q3] = [values[Math.floor(values.length * 0.1)], values[Math.floor(values.length * 0.9)]];
  if (high - low > 12 * (q3 - q1) && q3 > q1) [low, high] = [q1 - (q3 - q1), q3 + (q3 - q1)];
  low = Math.min(low, 0, ...g.points.map((p) => p.y));
  high = Math.max(high, 0, ...g.points.map((p) => p.y));
  if (high - low < 1e-9) [low, high] = [low - 1, high + 1];
  const pad = (high - low) * 0.1;
  low -= pad;
  high += pad;

  const px = (x: number) => Math.round((g.x + ((x - g.xMin) / (g.xMax - g.xMin)) * g.width) * 10) / 10;
  const py = (y: number) => Math.round((g.y + ((high - y) / (high - low)) * g.height) * 10) / 10;

  const curves: [number, number][][] = [];
  let current: [number, number][] = [];
  for (const s of samples) {
    const inside = Number.isFinite(s.y) && s.y >= low && s.y <= high;
    if (inside) current.push([px(s.x), py(s.y)]);
    else if (current.length) {
      curves.push(current);
      current = [];
    }
  }
  if (current.length) curves.push(current);

  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  return {
    curves: curves.filter((c) => c.length > 1),
    /** Where the axes cross on the board; held at the edge when zero is out of view. */
    xAxisY: py(0),
    yAxisX: px(clamp(0, g.xMin, g.xMax)),
    xMarks: marks(g.xMin, g.xMax, 8).map((v) => ({ at: px(v), label: String(v) })),
    yMarks: marks(low, high, 6).map((v) => ({ at: py(v), label: String(v) })),
    points: g.points.filter((p) => p.x >= g.xMin && p.x <= g.xMax).map((p) => ({ x: px(p.x), y: py(p.y), label: p.label })),
  };
}
