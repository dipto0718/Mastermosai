"use client";
import { useEffect, useState } from "react";
import type { AIStatus } from "@/lib/config";

/** Which AI is connected, read once when the page opens. */
export function useAIStatus(): AIStatus | null {
  const [status, setStatus] = useState<AIStatus | null>(null);
  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json() as Promise<{ ai: AIStatus }>)
      .then((s) => setStatus(s.ai))
      .catch(() => {});
  }, []);
  return status;
}

export function AIStatusBanner({ status }: { status: AIStatus | null }) {
  if (!status || (status.connected && !status.testMode)) return null;
  return (
    <div role="alert" className="shrink-0 border-b border-border bg-little-soft px-3 py-2 text-sm">
      {status.connected ? (
        <>
          <strong>Test mode (NVIDIA).</strong> Don&apos;t type or upload real personal details: NVIDIA may keep what is sent. Not for real
          students.
        </>
      ) : (
        <>
          <strong>The teachers aren&apos;t connected yet.</strong> {status.message}
        </>
      )}
    </div>
  );
}
