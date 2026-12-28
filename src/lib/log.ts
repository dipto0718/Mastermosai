import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

type Level = "info" | "warn" | "error";
type Fields = Record<string, string | number | boolean | null | undefined>;

const current = new AsyncLocalStorage<{ requestId: string }>();

/** Everything logged inside `work` carries this request's id, so one lesson's lines can be found together. */
export function withRequestId<T>(requestId: string, work: () => T): T {
  return current.run({ requestId }, work);
}

/** Vercel's own id when there is one, so these lines match the ones in its dashboard. */
export function requestIdOf(request: Request): string {
  return request.headers.get("x-vercel-id") ?? crypto.randomUUID();
}

const hideKeys = (s: string) => s.replace(/\b(nvapi-|sk-ant-|sb_secret_)[\w-]+/g, "$1***");

function describe(err: unknown): Fields {
  if (!(err instanceof Error)) return { error: hideKeys(String(err)).slice(0, 300) };
  const api = err as Error & { status?: number; requestID?: string | null; digest?: string };
  return {
    error: err.name,
    message: hideKeys(err.message).slice(0, 300),
    status: api.status,
    apiRequestId: api.requestID ?? undefined,
    digest: api.digest,
    at: err.stack?.split("\n").find((l) => l.includes("src"))?.trim().slice(0, 200),
  };
}

/**
 * One JSON object per line, so hosting dashboards can search and chart it. Never pass what a student wrote, their
 * name or their address: these lines are for finding faults, not for reading classes.
 */
export function log(level: Level, event: string, fields: Fields = {}, err?: unknown): void {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...current.getStore(), ...fields, ...(err === undefined ? {} : describe(err)) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
