import type { Instrumentation } from "next";

/** Errors nothing else caught. The path is logged without its query, which can hold what a student typed. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { log } = await import("./lib/log");
  log("error", "uncaught", { path: request.path.split("?")[0], method: request.method, route: context.routePath }, err);
};
