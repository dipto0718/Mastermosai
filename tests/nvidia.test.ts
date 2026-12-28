import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuideEvent } from "@/lib/events";
import { PYTHAGORAS_BOARD } from "@/lib/sample-board";
import { GuideRequest } from "@/lib/schemas";
import { Board } from "@/lib/whiteboard";

/** Runs the real mediator and the real OpenAI client against a simulated NVIDIA API. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely typed recorded request bodies
type Recorded = { headers: http.IncomingHttpHeaders; body: Record<string, any> };
let requests: Recorded[] = [];
let failWith = 0;
let badJsonFirst = false;
let dropFirstStream = false;
let stallFirstStream = false;
let streams = 0;
let server: http.Server;

const ROUTE = {
  route: "akash_master",
  reply: "Let me take this to Akash Master.",
  briefing: { mode: "concept", topic: "Pythagoras", studentNeeds: "intuition", focus: "3-4-5", shouldDraw: true },
};
const NOTES = { subject: "Maths", summary: "Pythagoras with a 3-4-5 triangle", memories: [] };

function reply(res: http.ServerResponse, content: string) {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ id: "c1", object: "chat.completion", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] }));
}

function chunk(delta: unknown, finish_reason: string | null = null) {
  return `data: ${JSON.stringify({ id: "c1", object: "chat.completion.chunk", created: 1, model: "m", choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
}

/** The model writes the board as a tagged block in its text; the server ends the stream at the stop sequence. */
function streamTool(res: http.ServerResponse, input: unknown) {
  // Single backslashes in LaTeX, as open models often write them.
  const json = JSON.stringify(input).replaceAll("\\\\", "\\");
  const text = `Watch the board.\n<tool name="draw_on_whiteboard">\n${json}\n`;
  res.write(chunk({ role: "assistant", reasoning_content: "Private thinking that must not be shown." }));
  for (let i = 0; i < text.length; i += 7) res.write(chunk({ content: text.slice(i, i + 7) }));
  res.write(chunk({}, "stop"));
  res.end("data: [DONE]\n\n");
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw);
      requests.push({ headers: req.headers, body });
      if (failWith) {
        res.writeHead(failWith, { "content-type": "application/json", "retry-after-ms": "1" });
        return res.end(JSON.stringify({ error: { message: "simulated failure" } }));
      }
      if (!body.stream) {
        const answer = body.response_format.json_schema.name === "class_notes" ? NOTES : ROUTE;
        if (badJsonFirst && requests.length === 1) return reply(res, "Sorry, here is my answer in words.");
        return reply(res, "```json\n" + JSON.stringify(answer) + "\n```");
      }
      streams++;
      res.writeHead(200, { "content-type": "text/event-stream" });
      if (dropFirstStream && streams === 1) {
        res.write(chunk({ content: "Half a sen" }));
        return res.end();
      }
      if (stallFirstStream && streams === 1) return void res.write(chunk({ content: "Half a sen" })); // and then nothing
      const toolRounds = JSON.stringify(body.messages).split("[Tool result").length - 1;
      if (toolRounds === 0) {
        return streamTool(res, {
          title: "Broken",
          steps: [
            { caption: "ok", elements: [{ type: "point", x: 10, y: 10 }] },
            { caption: "bad", elements: [{ type: "point", x: 5000, y: 1 }] },
          ],
        });
      }
      if (toolRounds === 1) return streamTool(res, PYTHAGORAS_BOARD);
      res.write(chunk({ content: "See the yellow formula: " }));
      res.write(chunk({ content: "$a^2+b^2=c^2$." }));
      res.write(chunk({}, "stop"));
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  await import("@/lib/personas/mediator");
}, 60_000);

afterAll(() => server.close());

beforeEach(() => {
  requests = [];
  streams = 0;
  failWith = 0;
  badJsonFirst = false;
  dropFirstStream = false;
  stallFirstStream = false;
  vi.stubEnv("AI_PROVIDER", "nvidia");
  vi.stubEnv("NVIDIA_API_KEY", "nvapi-test");
  vi.stubEnv("NVIDIA_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`);
});
afterEach(() => vi.unstubAllEnvs());

async function run(message: string, extra: Record<string, unknown> = {}) {
  const { runClassroomTurn } = await import("@/lib/personas/mediator");
  const events: GuideEvent[] = [];
  const req = GuideRequest.parse({ message, profile: { name: "Riya", level: "Class 9-10", institution: "City School" }, ...extra });
  for await (const e of runClassroomTurn(req, new AbortController().signal)) events.push(e);
  return events;
}

describe("classroom on NVIDIA", () => {
  it("routes, draws live, redraws a rejected board, teaches and takes notes", async () => {
    const events = await run("Explain Pythagoras");
    expect(events[0]).toEqual({ type: "little_master", text: ROUTE.reply });
    const board = events.find((e) => e.type === "board")!;
    const discarded = events.find((e) => e.type === "board_discard")!;
    expect(events.filter((e) => e.type === "board")).toHaveLength(1);
    expect(discarded.id).not.toBe(board.id);
    expect(events.filter((e) => e.type === "board_live" && e.id === board.id).length).toBeGreaterThan(3);
    expect(board.board).toEqual(Board.parse(PYTHAGORAS_BOARD)); // \\sqrt survived its single backslash
    expect(events.find((e) => e.type === "akash_end")).toMatchObject({
      text: expect.stringMatching(/Watch the board\.[^<]*See the yellow formula: \$a\^2\+b\^2=c\^2\$\.$/),
      boardTitles: ["Pythagoras' theorem"],
    });
    expect(events.at(-1)).toMatchObject({ type: "notes", notes: { summary: NOTES.summary } });
    expect(JSON.stringify(events)).not.toMatch(/Private thinking|<tool|Tool result/);

    const [router, teach1, teach2] = requests;
    expect(requests).toHaveLength(5);
    expect(router.headers.authorization).toBe("Bearer nvapi-test");
    expect(router.body).toMatchObject({ model: "nvidia/nemotron-3.5-super-vl-120b-a12b", reasoning_effort: "none", temperature: 0.2, stream: false });
    expect(router.body.response_format).toMatchObject({ type: "json_schema", json_schema: { name: "router_decision", strict: true } });

    expect(teach1.body).toMatchObject({ stream: true, stop: ["</tool>"], temperature: 0.2 });
    expect(teach1.body.tools).toBeUndefined();
    // One system message, first, with the tool instructions and the lesson briefing inside it.
    expect(teach1.body.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
    expect(teach1.body.messages[0].content).toContain("Mode: Concept");
    expect(teach1.body.messages[0].content).toContain('<tool name="draw_on_whiteboard">');
    expect(teach1.body.messages[0].content).not.toContain("prefixItems");

    const [call, result] = teach2.body.messages.slice(-2);
    expect(call.role).toBe("assistant");
    expect(call.content).toMatch(/^Watch the board\.[\s\S]*<\/tool>$/);
    expect(result).toMatchObject({ role: "user" });
    expect(result.content).toMatch(/ERROR: Invalid board/);
  });

  it("asks once for the exact picture when the board was drawn by hand", async () => {
    const events = await run("Explain the human eye");
    // Round 1 is invalid, round 2 is fine but hand-drawn, round 3 explains in words.
    expect(events.filter((e) => e.type === "board")).toHaveLength(0);
    expect(requests[1].body.messages[0].content).toContain('figure element named "human_eye"');
    expect(requests[3].body.messages.at(-1).content).toMatch(/ready-made figure element named "human_eye"/);
  });

  it("never sends the student's name or school", async () => {
    await run("Explain Pythagoras");
    expect(JSON.stringify(requests.map((r) => r.body))).not.toMatch(/Riya|City School/);
    expect(requests[0].body.messages[0].content).toContain("Level: Class 9-10");
  });

  it("sends photos as images and a PDF as its page images", async () => {
    const photo = "data:image/jpeg;base64,AAAA";
    const page = "data:image/jpeg;base64,BBBB";
    await run("Solve this", { image: photo, imageSource: "upload", pdf: { name: "sheet.pdf", dataUrl: "data:application/pdf;base64,JVBERi0=", pages: [page] } });
    const content = requests[0].body.messages.at(-1).content;
    expect(content.slice(0, 2)).toEqual([
      { type: "image_url", image_url: { url: page } },
      { type: "image_url", image_url: { url: photo } },
    ]);
    expect(JSON.stringify(requests[0].body)).not.toContain("application/pdf");
  });

  it("asks again when an answer isn't valid JSON", async () => {
    badJsonFirst = true;
    const events = await run("Explain Pythagoras");
    expect(events[0]).toEqual({ type: "little_master", text: ROUTE.reply });
    expect(requests).toHaveLength(6);
  });

  it("repeats a round whose connection dropped, without doubling the text", async () => {
    dropFirstStream = true;
    const events = await run("Explain Pythagoras");
    expect(events.find((e) => e.type === "akash_end")).toMatchObject({ text: expect.stringMatching(/^Watch the board\./) });
    expect(JSON.stringify(events.find((e) => e.type === "akash_end"))).not.toContain("Half a sen");
  });

  it("asks a second time when the service stalls, and uses whichever answers first", async () => {
    const { firstToAnswer } = await import("@/lib/ai/nvidia");
    const aborted: number[] = [];
    const asker = (delays: (number | "fail")[]) => {
      let n = 0;
      return (signal: AbortSignal) => {
        const me = n++;
        signal.addEventListener("abort", () => aborted.push(me));
        const d = delays[me];
        return new Promise<number>((resolve, reject) => (d === "fail" ? setTimeout(() => reject(new Error("no")), 5) : setTimeout(() => resolve(me), d)));
      };
    };
    expect(await firstToAnswer(asker([5]), 50)).toBe(0); // quick: asked once
    expect(await firstToAnswer(asker([300, 5]), 20)).toBe(1); // stalled: the second wins
    expect(aborted).toEqual([0]);
    expect(await firstToAnswer(asker([60, "fail"]), 20)).toBe(0); // the second fails: the first still counts
    await expect(firstToAnswer(asker(["fail"]), 50)).rejects.toThrow("no"); // a plain error isn't retried
  });

  it("says at once when pictures can't be opened, without starting a lesson", async () => {
    failWith = 503;
    const { aiErrorKind } = await import("@/lib/ai");
    const err = await run("Solve this", { image: "data:image/jpeg;base64,AAAA" }).then(() => null, (e: unknown) => e);
    expect(aiErrorKind(err)).toBe("unavailable");
    expect(streams).toBe(0);
    expect(requests.every((r) => !r.body.stream)).toBe(true);
  });

  it("starts the round again when the teacher goes silent mid-sentence", async () => {
    const { TIME_LIMITS } = await import("@/lib/time-limits");
    const usual = TIME_LIMITS.silenceNvidia;
    TIME_LIMITS.silenceNvidia = 150;
    stallFirstStream = true;
    const events = await run("Explain Pythagoras").finally(() => (TIME_LIMITS.silenceNvidia = usual));
    const end = events.find((e) => e.type === "akash_end");
    expect(end).toMatchObject({ text: expect.stringMatching(/^Watch the board\./) });
    expect(JSON.stringify(end)).not.toContain("Half a sen");
  });

  it("holds back a tag split across chunks and leaves ordinary < signs alone", async () => {
    const { ToolTextParser } = await import("@/lib/ai/nvidia");
    const read = (chunks: string[]) => {
      const parser = new ToolTextParser();
      const parts = chunks.flatMap((c) => parser.push(c));
      const { rest, tool } = parser.finish();
      return { text: parts.map((p) => (p.type === "text" ? p.text : "")).join("") + rest, tool };
    };
    expect(read(["If x <", " 5 and y <t", "hen stop <"])).toEqual({ text: "If x < 5 and y <then stop <", tool: null });
    const r = read(["Look: <to", 'ol name="dra', 'w"', '>{"a"', ":1}</to", "ol>ignored"]);
    expect(r.text).toBe("Look: ");
    expect(r.tool).toMatchObject({ name: "draw", input: { a: 1 } });
  });

  it("reads a board written with small JSON slips", async () => {
    const { extractJson } = await import("@/lib/ai/nvidia");
    expect(extractJson('{"a":[white],"b":[1,2,],"latex":"\\\\frac{1}{2}",}')).toEqual({ a: ["white"], b: [1, 2], latex: "\\frac{1}{2}" });
    expect(extractJson("no json here")).toBeUndefined();
  });

  it("reports a rejected key and the rate limit as what they are", async () => {
    const { aiErrorKind } = await import("@/lib/ai");
    for (const [status, kind] of [[401, "auth"], [404, "auth"], [429, "busy"], [503, "unavailable"]] as const) {
      failWith = status;
      const err = await run("Explain Pythagoras").then(() => null, (e: unknown) => e);
      expect(aiErrorKind(err), String(status)).toBe(kind);
    }
  });
});

describe("choosing the AI", () => {
  it("uses Claude unless NVIDIA is asked for, even if an NVIDIA key is present", async () => {
    const { getAIStatus } = await import("@/lib/config");
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    vi.stubEnv("AI_PROVIDER", "");
    expect(getAIStatus()).toMatchObject({ provider: "claude", connected: true, testMode: false });
  });

  it("marks NVIDIA as test mode and keeps it off a live site without a licence", async () => {
    const { getAIStatus } = await import("@/lib/config");
    expect(getAIStatus()).toMatchObject({ provider: "nvidia", connected: true, testMode: true });
    vi.stubEnv("NODE_ENV", "production");
    expect(getAIStatus()).toMatchObject({ connected: false });
    vi.stubEnv("NVIDIA_PRODUCTION_LICENSED", "1");
    expect(getAIStatus()).toMatchObject({ connected: true, testMode: false });
    vi.stubEnv("NVIDIA_API_KEY", "");
    expect(getAIStatus()).toMatchObject({ connected: false });
  });
});
