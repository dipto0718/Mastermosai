/** Grey shapes in the place of what is coming, so a page never opens blank and nothing jumps when it arrives. */
function Bone({ className = "" }: { className?: string }) {
  return <div className={`rounded-lg bg-surface-2 motion-safe:animate-pulse ${className}`} />;
}

function Opening({ what, className, children }: { what: string; className: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-label={`Opening ${what}`} className={className}>
      {children}
    </div>
  );
}

export function ClassroomSkeleton() {
  return (
    <Opening what="the classroom" className="flex h-dvh flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <Bone className="h-7 w-32" />
        <Bone className="ml-auto h-8 w-9 sm:w-24" />
        <Bone className="h-8 w-9 sm:w-28" />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-full flex-col md:w-[46%] md:border-r md:border-border">
          <div className="flex flex-1 gap-3 px-3 py-4">
            <Bone className="h-9 w-9 shrink-0 rounded-full" />
            <Bone className="h-24 w-3/4 rounded-2xl" />
          </div>
          <div className="space-y-2 border-t border-border p-2">
            <Bone className="h-7 w-full" />
            <Bone className="h-11 w-full rounded-xl" />
          </div>
        </div>
        <div className="hidden flex-1 flex-col gap-2 p-3 md:flex">
          <Bone className="h-9 w-full" />
          <div className="flex-1 rounded-xl border-[6px] border-board-edge bg-board" />
        </div>
      </div>
    </Opening>
  );
}

export function PlannerSkeleton() {
  return (
    <Opening what="your study planner" className="mx-auto w-full max-w-4xl flex-1 px-4 pb-16">
      <div className="flex items-center justify-between py-4">
        <Bone className="h-7 w-32" />
        <Bone className="h-9 w-28" />
      </div>
      <Bone className="mt-4 h-8 w-52" />
      <Bone className="mt-6 h-72 w-full rounded-2xl" />
    </Opening>
  );
}

export function OnboardingSkeleton() {
  return (
    <Opening what="the welcome questions" className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-4">
      <div className="flex items-center justify-between">
        <Bone className="h-7 w-32" />
        <Bone className="h-5 w-20" />
      </div>
      <Bone className="mt-3 h-1.5 w-full rounded-full" />
      <div className="mt-8 flex gap-3">
        <Bone className="h-11 w-11 shrink-0 rounded-full" />
        <Bone className="h-20 w-full rounded-2xl" />
      </div>
      <Bone className="mt-6 h-14 w-full rounded-xl" />
    </Opening>
  );
}

export function LoginSkeleton() {
  return (
    <Opening what="the sign-in page" className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-4 py-10">
      <Bone className="mx-auto h-8 w-40" />
      <Bone className="mx-auto h-7 w-64" />
      <Bone className="mt-4 h-28 w-full rounded-xl" />
    </Opening>
  );
}
