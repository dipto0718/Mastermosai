/** How long to wait for things before giving up, in milliseconds. The host stops a request at 300 seconds. */
export const TIME_LIMITS = {
  /** A whole classroom turn; leaves time to save the class and say what happened. */
  turn: 270_000,
  /** Little Master's short answers: routing a message, taking notes. */
  short: 45_000,
  plan: 200_000,
  /** Silence in the middle of a lesson. Claude can think quietly for a while; NVIDIA's model runs without thinking. */
  silenceClaude: 120_000,
  silenceNvidia: 30_000,
  database: 10_000,
};

/** The caller's signal, plus a time limit. */
export function within(ms: number, signal?: AbortSignal | null): AbortSignal {
  const limit = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, limit]) : limit;
}

export class WentSilent extends Error {
  name = "WentSilent";
}

/** The next item of a stream, or an error if it stays silent too long. `stop` ends the stalled request. */
export async function nextWithin<T>(stream: AsyncIterator<T>, ms: number, stop: () => void): Promise<IteratorResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silence = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new WentSilent(`no answer for ${Math.round(ms / 1000)} s`));
      stop();
    }, ms);
  });
  try {
    return await Promise.race([stream.next(), silence]);
  } finally {
    clearTimeout(timer);
  }
}

/** `fetch` that gives up, for database calls. */
export const databaseFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: within(TIME_LIMITS.database, init?.signal) });
