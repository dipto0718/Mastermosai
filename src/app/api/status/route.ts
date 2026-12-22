import { connection } from "next/server";
import { getAIStatus, isSupabaseConfigured } from "@/lib/config";

/** Which services are connected, so the app can say so instead of failing silently. */
export async function GET() {
  await connection();
  return Response.json(
    { ai: getAIStatus(), accounts: isSupabaseConfigured() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
