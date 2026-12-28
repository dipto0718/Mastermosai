/** The largest request the app itself sends: a photo, a PDF with its page pictures, and the class so far. */
const LARGEST_BODY = 16_000_000;

/** Turns away requests this app's own pages would never send. Null if the request is fine. */
export function notFromThisApp(request: Request): Response | null {
  // Browsers set this header themselves. It stops other websites from using their visitors to spend this app's AI.
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Please use Mastermosai itself." }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > LARGEST_BODY) return Response.json({ error: "That is too big to send." }, { status: 413 });
  return null;
}
