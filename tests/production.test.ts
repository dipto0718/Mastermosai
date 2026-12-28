import { afterEach, describe, expect, it, vi } from "vitest";
import { notFromThisApp } from "@/lib/guard";
import { log, withRequestId } from "@/lib/log";
import { overLimit, rulesFor, takeFromMemory } from "@/lib/rate-limit";
import { nextWithin, WentSilent, within } from "@/lib/time-limits";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const from = (address: string, headers: Record<string, string> = {}) => new Request("https://app.test/api/guide", { method: "POST", headers: { "x-real-ip": address, ...headers } });

describe("rate limits", () => {
  it("counts within a window and starts again after it", () => {
    const rule = { key: "test:a", limit: 2, seconds: 60 };
    expect(takeFromMemory(rule, 1, 0).allowed).toBe(true);
    expect(takeFromMemory(rule, 1, 1000).allowed).toBe(true);
    expect(takeFromMemory(rule, 1, 2000)).toEqual({ allowed: false, retryAfter: 58 });
    expect(takeFromMemory(rule, 1, 60_000).allowed).toBe(true);
  });

  it("stops a flood with a clear message, without touching anyone else", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("RATE_LIMIT_PER_MINUTE", "2"); // guests share an address, so three times that: 6
    for (let i = 0; i < 6; i++) expect(await overLimit(from("203.0.113.1"), null)).toBeNull();
    const refused = await overLimit(from("203.0.113.1"), null);
    expect(refused?.status).toBe(429);
    expect(Number(refused?.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await refused?.json()).toMatchObject({ code: "rate_limited", error: expect.stringMatching(/wait \d+ seconds/) });
    expect(await overLimit(from("203.0.113.2"), null)).toBeNull();
    expect(await overLimit(from("203.0.113.1"), "a-signed-in-student")).toBeNull();
  });

  it("can cap the whole site for a day", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("RATE_LIMIT_WHOLE_SITE_PER_DAY", "3");
    for (const n of [1, 2, 3]) expect(await overLimit(from(`198.51.100.${n}`), null)).toBeNull();
    expect((await overLimit(from("198.51.100.9"), null))?.status).toBe(429);
  });

  it("never keeps the address itself", () => {
    expect(JSON.stringify(rulesFor(from("203.0.113.77"), null))).not.toContain("203.0.113.77");
  });
});

describe("requests from elsewhere", () => {
  it("refuses other websites and oversized bodies, and lets the app through", () => {
    expect(notFromThisApp(from("1.1.1.1", { "sec-fetch-site": "cross-site" }))?.status).toBe(403);
    expect(notFromThisApp(from("1.1.1.1", { "content-length": "99000000" }))?.status).toBe(413);
    expect(notFromThisApp(from("1.1.1.1", { "sec-fetch-site": "same-origin", "content-length": "2000" }))).toBeNull();
  });
});

describe("time limits", () => {
  it("gives up on a stream that goes silent, and ends its request", async () => {
    const stop = vi.fn();
    const silent = { next: () => new Promise<IteratorResult<string>>(() => {}) };
    await expect(nextWithin(silent, 20, stop)).rejects.toBeInstanceOf(WentSilent);
    expect(stop).toHaveBeenCalledOnce();
    const talking = { next: async () => ({ done: false as const, value: "hi" }) };
    expect(await nextWithin(talking, 20, stop)).toEqual({ done: false, value: "hi" });
  });
  it("stops when either the student or the clock says so", async () => {
    const student = new AbortController();
    const signal = within(10_000, student.signal);
    student.abort();
    expect(signal.aborted).toBe(true);
    const clock = within(5);
    await new Promise((r) => setTimeout(r, 30));
    expect(clock.aborted).toBe(true);
  });
});

describe("logs", () => {
  it("writes one line of JSON with the request's id, and hides keys", () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((l: string) => void lines.push(l));
    withRequestId("req-1", () => log("error", "turn_failed", { kind: "auth" }, new Error("bad key nvapi-abc_DEF-123 and sk-ant-xyz")));
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({ level: "error", event: "turn_failed", requestId: "req-1", kind: "auth", error: "Error", message: "bad key nvapi-*** and sk-ant-***" });
  });
});
