"use client";
import { CalendarCheck, FileText, ImagePlus, NotebookPen, Plus, Send, Square, X } from "lucide-react";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AIStatusBanner, useAIStatus } from "@/components/AIStatusBanner";
import { ClassroomSkeleton } from "@/components/Skeletons";
import { Markdown } from "@/components/Markdown";
import { Logo, PERSONA, PersonaAvatar } from "@/components/Persona";
import { StudentCanvas } from "@/components/whiteboard/StudentCanvas";
import { Whiteboard, type BoardItem } from "@/components/whiteboard/Whiteboard";
import { decodeEvents, type GuideEvent } from "@/lib/events";
import { guestStore, type StoredTurn } from "@/lib/guest-store";
import { mergeMemories } from "@/lib/memory";
import { MAX_PDF_DATA_URL, MAX_PDF_PAGES, MODE_LABELS, TEACHING_MODES, type ChatTurn, type LearnerMemory, type LearnerProfile, type TeachingMode } from "@/lib/schemas";
import { renderPdfPages } from "@/lib/pdf-pages";
import { readAttachment } from "@/lib/read-attachment";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Board } from "@/lib/whiteboard";
import { useIsClient } from "@/lib/use-is-client";

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

function suggestions(profile: LearnerProfile | null): string[] {
  const out: string[] = [];
  const hard = profile?.difficultSubjects[0];
  if (hard) out.push(`I find ${hard} difficult. Where should I start?`);
  if (profile?.exam) out.push(`Make me a plan for ${profile.exam.name}${profile.exam.date ? ` by ${profile.exam.date}` : ""}`);
  out.push("Explain Pythagoras' theorem with a drawing");
  if (profile?.goals.includes("Learn to code")) out.push("Teach me what a loop is in Python");
  out.push("Give me 3 practice questions on fractions");
  return out.slice(0, 4);
}

export default function ClassroomPage() {
  return (
    <Suspense fallback={<ClassroomSkeleton />}>
      <ClassroomGate />
    </Suspense>
  );
}

function ClassroomGate() {
  // A task from the study planner arrives as ?ask=...; it is prefilled, never sent automatically.
  const ask = useSearchParams().get("ask")?.slice(0, 2000) ?? "";
  // Guest data lives in this browser, so the classroom renders after hydration.
  return useIsClient() ? <Classroom key={ask} initialAsk={ask} /> : <ClassroomSkeleton />;
}

function Classroom({ initialAsk }: { initialAsk: string }) {
  const [initialRoom] = useState(() => guestStore.getClassroom());
  const [profile, setProfile] = useState<LearnerProfile | null>(() => guestStore.getProfile());
  const [memories, setMemories] = useState<LearnerMemory[]>(() => guestStore.getMemories());
  const [signedIn, setSignedIn] = useState(false);
  const [turns, setTurns] = useState<StoredTurn[]>(initialRoom.turns);
  const [conversationId, setConversationId] = useState<string | null>(initialRoom.conversationId);
  const loaded = true;
  const [input, setInput] = useState(initialAsk);
  const [image, setImage] = useState<string | null>(null);
  const [imageSource, setImageSource] = useState<"canvas" | "upload">("upload");
  const [pdf, setPdf] = useState<{ name: string; dataUrl: string; pages?: string[] } | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [reading, setReading] = useState(false);
  const [live, setLive] = useState<{ id: string; board: Board } | null>(null);
  const liveIdRef = useRef<string | null>(null);
  const [mode, setMode] = useState<TeachingMode | null>(null);
  const [busy, setBusy] = useState(false);
  const aiStatus = useAIStatus();
  const [activeBoard, setActiveBoard] = useState(0);
  const [boardPane, setBoardPane] = useState<"teacher" | "mine">("teacher");
  const [mobileTab, setMobileTab] = useState<"chat" | "board">("chat");
  const [newBoardDot, setNewBoardDot] = useState(false);
  const mobileTabRef = useRef(mobileTab);
  useEffect(() => {
    mobileTabRef.current = mobileTab;
  }, [mobileTab]);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Signed-in students: load their profile and AI Brain from the server.
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase?.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      setSignedIn(true);
      const res = await fetch("/api/profile").catch(() => null);
      if (res?.ok) {
        const body = (await res.json()) as { profile: LearnerProfile | null; memories: LearnerMemory[] };
        if (body.profile) setProfile(body.profile);
        setMemories(body.memories);
      }
    });
  }, []);

  useEffect(() => {
    guestStore.setClassroom({ turns, conversationId });
  }, [turns, conversationId]);

  const boards = useMemo(() => turns.flatMap((t) => t.boards ?? []), [turns]);
  const boardItems = useMemo<BoardItem[]>(() => {
    const items: BoardItem[] = turns.flatMap((t) =>
      (t.boards ?? []).map((board, i) => ({ key: t.boardIds?.[i] ?? `${t.id}:${i}`, board, live: false, startAtEnd: Boolean(t.liveDrawn) })),
    );
    if (live) items.push({ key: live.id, board: live.board, live: true, startAtEnd: true });
    return items;
  }, [turns, live]);

  // Keep the newest message, notes chip included, in view.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  const updateLast = useCallback((speaker: StoredTurn["speaker"], fn: (t: StoredTurn) => StoredTurn) => {
    setTurns((ts) => {
      for (let i = ts.length - 1; i >= 0; i--) {
        if (ts[i].speaker === speaker) {
          const copy = [...ts];
          copy[i] = fn(ts[i]);
          return copy;
        }
      }
      return ts;
    });
  }, []);

  const handleEvent = useCallback(
    (e: GuideEvent, boardCount: { n: number }) => {
      switch (e.type) {
        case "little_master":
          setTurns((ts) => [...ts, { id: uid(), speaker: "little_master", text: e.text }]);
          break;
        case "akash_start":
          setTurns((ts) => [...ts, { id: uid(), speaker: "akash_master", text: "", boards: [] }]);
          break;
        case "akash_delta":
          updateLast("akash_master", (t) => ({ ...t, text: t.text + e.text }));
          break;
        case "board_live":
          if (liveIdRef.current !== e.id) {
            // Akash Master just picked up the chalk: bring the board into view.
            liveIdRef.current = e.id;
            setActiveBoard(boardCount.n);
            setBoardPane("teacher");
            if (mobileTabRef.current === "chat") {
              setMobileTab("board");
              setNewBoardDot(false);
            }
          }
          setLive({ id: e.id, board: e.board });
          break;
        case "board": {
          const wasLive = liveIdRef.current === e.id;
          updateLast("akash_master", (t) => ({
            ...t,
            boards: [...(t.boards ?? []), e.board],
            boardIds: [...(t.boardIds ?? (t.boards ?? []).map((_, i) => `${t.id}:${i}`)), e.id],
            liveDrawn: t.liveDrawn || wasLive,
          }));
          liveIdRef.current = null;
          setLive(null);
          setActiveBoard(boardCount.n++);
          setBoardPane("teacher");
          if (!wasLive && mobileTabRef.current === "chat") setNewBoardDot(true);
          break;
        }
        case "board_discard":
          if (liveIdRef.current === e.id) {
            liveIdRef.current = null;
            setLive(null);
          }
          break;
        case "akash_end":
          updateLast("akash_master", (t) => ({ ...t, text: e.text, boardTitles: e.boardTitles }));
          break;
        case "notes":
          updateLast("akash_master", (t) => ({ ...t, notes: e.notes.summary }));
          if (!signedIn) {
            setMemories((m) => {
              const merged = mergeMemories(m, e.notes.memories);
              guestStore.setMemories(merged);
              return merged;
            });
          }
          break;
        case "saved":
          setConversationId(e.conversationId);
          break;
        case "error":
          setTurns((ts) => [...ts, { id: uid(), speaker: "little_master", text: `Oh no, ${e.message}` }]);
          break;
      }
    },
    [signedIn, updateLast],
  );

  async function send(text: string, attached: string | null = image, source: "canvas" | "upload" = imageSource, sheet = pdf) {
    const fallback =
      sheet || (attached && source === "upload") ? "Please solve this problem step by step." : attached ? "Please check my working on the board." : "";
    const message = text.trim() || fallback;
    if (!message || busy) return;
    const history: ChatTurn[] = turns.map((t) => ({ speaker: t.speaker, text: t.text, boardTitles: t.boardTitles }));
    setTurns((ts) => [...ts, { id: uid(), speaker: "student", text: message, imageThumb: attached ?? undefined, pdfName: sheet?.name }]);
    setInput("");
    setImage(null);
    setPdf(null);
    setUploadError("");
    liveIdRef.current = null;
    setLive(null);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const boardCount = { n: boards.length };
    let picturesDown = false;
    try {
      const res = await fetch("/api/guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history, mode, profile, memories: signedIn ? [] : memories, image: attached, imageSource: source, pdf: sheet, conversationId }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        handleEvent({ type: "error", message: err?.error ?? "I couldn't reach the classroom. Please try again." }, boardCount);
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const { events, rest } = decodeEvents(buffer);
        buffer = rest;
        for (const ev of events) {
          if (ev.type === "error" && ev.code === "pictures") picturesDown = true;
          else handleEvent(ev, boardCount);
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        handleEvent({ type: "error", message: "the connection dropped. Please try again." }, boardCount);
      }
    } finally {
      // A lesson that failed or was stopped before it began leaves no empty bubble behind.
      setTurns((ts) => ts.filter((t) => t.speaker !== "akash_master" || t.text.trim() || t.boards?.length));
      setBusy(false);
      abortRef.current = null;
      liveIdRef.current = null;
      setLive(null);
    }
    if (picturesDown) await readHere(text.trim(), attached, source, sheet);
  }

  /** The AI can't open pictures right now: read the problem on this device and let the student check it before sending. */
  async function readHere(typed: string, attached: string | null, source: "canvas" | "upload", sheet: typeof pdf) {
    const say = (words: string) => setTurns((ts) => [...ts, { id: uid(), speaker: "little_master", text: words }]);
    if (source === "canvas" && !sheet) {
      say("Akash Master can't look at drawings just now. Please type what you drew or the step you're stuck on, and he'll help.");
      return;
    }
    setReading(true);
    try {
      const words = await readAttachment({ image: attached, pdf: sheet?.dataUrl ?? null, language: profile?.language });
      if (!words) throw new Error("nothing readable");
      setInput([typed, words].filter(Boolean).join("\n\n").slice(0, 8000));
      say("Akash Master can't open pictures just now, so I read yours right here on your device. The words are in the message box: please correct anything I got wrong, especially numbers and signs, then press send.");
    } catch {
      setInput(typed);
      say("Akash Master can't open pictures just now, and I couldn't read this one clearly myself. Please type the problem and he'll solve it.");
    } finally {
      setReading(false);
    }
  }

  function newClass() {
    abortRef.current?.abort();
    setTurns([]);
    setConversationId(null);
    setActiveBoard(0);
    liveIdRef.current = null;
    setLive(null);
    guestStore.clearClassroom();
  }

  function onPickFile(file: File | undefined) {
    setUploadError("");
    if (!file) return;
    if (file.type === "application/pdf") {
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result);
        if (dataUrl.length > MAX_PDF_DATA_URL) {
          setUploadError("That PDF is too big. Please upload one under 3 MB, or a photo of just the problem.");
          return;
        }
        const name = file.name.slice(0, 200);
        if (aiStatus?.provider !== "nvidia") {
          setImage(null);
          setPdf({ name, dataUrl });
          return;
        }
        // NVIDIA can't read PDFs, so its pages travel as images.
        try {
          const { pages, total } = await renderPdfPages(dataUrl);
          setImage(null);
          setPdf({ name, dataUrl, pages });
          if (total > MAX_PDF_PAGES) setUploadError(`Only the first ${MAX_PDF_PAGES} of ${total} pages will be read.`);
        } catch {
          setUploadError("Sorry, that PDF could not be opened. Please upload a photo of the problem.");
        }
      };
      reader.readAsDataURL(file);
      return;
    }
    if (!file.type.startsWith("image/")) {
      setUploadError("Please upload a photo (JPG, PNG) or a PDF of the problem.");
      return;
    }
    // Photos are shrunk and converted to JPEG so they travel light and any phone format works.
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      setPdf(null);
      setImage(c.toDataURL("image/jpeg", 0.85));
      setImageSource("upload");
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => setUploadError("Sorry, that photo could not be opened. Please try a JPG or PNG.");
    img.src = URL.createObjectURL(file);
  }

  const boardPanel = (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex gap-1 rounded-lg bg-surface-2 p-1 text-sm" role="tablist" aria-label="Board">
        {(["teacher", "mine"] as const).map((p) => (
          <button key={p} role="tab" aria-selected={boardPane === p} onClick={() => setBoardPane(p)} className={`flex-1 rounded-md px-3 py-1.5 ${boardPane === p ? "bg-surface font-medium shadow-sm" : "text-muted"}`}>
            {p === "teacher" ? "Akash Master's board" : "My board"}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {boardPane === "teacher" ? (
          <Whiteboard items={boardItems} activeIndex={Math.min(activeBoard, Math.max(0, boardItems.length - 1))} onSelect={setActiveBoard} />
        ) : (
          <StudentCanvas
            disabled={busy}
            onSend={(url) => {
              setMobileTab("chat");
              void send(input, url, "canvas", null);
            }}
          />
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex min-w-0 shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <Link href="/" aria-label="Mastermosai home">
          <Logo className="text-lg" />
        </Link>
        <div className="ml-auto flex items-center gap-1">
          {busy && (
            <button onClick={() => abortRef.current?.abort()} aria-label="Stop" title="Stop" className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-border px-2.5 py-1.5 text-sm">
              <Square size={14} /> <span className="hidden sm:inline">Stop</span>
            </button>
          )}
          <Link href="/planner" className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm hover:bg-surface-2" title="Study planner">
            <CalendarCheck size={15} /> <span className="hidden sm:inline">Planner</span>
          </Link>
          <button onClick={newClass} aria-label="New class" title="New class" className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-border px-2.5 py-1.5 text-sm hover:bg-surface-2">
            <Plus size={14} /> <span className="hidden sm:inline">New class</span>
          </button>
          {!signedIn && (
            <Link href="/login?next=/classroom" className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-surface-2">
              Sign in
            </Link>
          )}
        </div>
      </header>

      <AIStatusBanner status={aiStatus} />
      <div className="flex shrink-0 border-b border-border md:hidden" role="tablist" aria-label="Classroom view">
        {(["chat", "board"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={mobileTab === t}
            onClick={() => {
              setMobileTab(t);
              if (t === "board") setNewBoardDot(false);
            }}
            className={`relative flex-1 py-2 text-sm ${mobileTab === t ? "border-b-2 border-akash font-medium" : "text-muted"}`}
          >
            {t === "chat" ? "Chat" : "Whiteboard"}
            {t === "board" && newBoardDot && <span className="absolute right-[30%] top-2 h-2 w-2 rounded-full bg-little" aria-label="New drawing" />}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
        <section className={`${mobileTab === "chat" ? "flex" : "hidden"} min-h-0 w-full flex-col md:flex md:w-[46%] md:border-r md:border-border`}>
          <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-live="polite">
            {loaded && turns.length === 0 && (
              <div className="flex gap-3">
                <PersonaAvatar speaker="little_master" />
                <div className="rounded-2xl rounded-tl-sm bg-little-soft px-4 py-3">
                  <p className="text-xs font-semibold text-little">Little Master</p>
                  <p className="mt-0.5">
                    {profile ? `Welcome back, ${profile.name}!` : "Welcome to class!"} Ask anything you&apos;re studying, or draw your working on
                    &ldquo;My board&rdquo;. I&apos;ll bring Akash Master in.
                    {!profile && (
                      <>
                        {" "}
                        <Link href="/onboarding" className="font-medium text-little underline">
                          Tell me about yourself
                        </Link>{" "}
                        so he can teach you better.
                      </>
                    )}
                  </p>
                </div>
              </div>
            )}
            {turns.map((t, i) => (
              <Turn key={t.id} turn={t} streaming={busy && i === turns.length - 1 && t.speaker === "akash_master"} onBoard={(title) => {
                const idx = boards.findIndex((b) => b.title === title);
                if (idx >= 0) {
                  setActiveBoard(idx);
                  setBoardPane("teacher");
                  setMobileTab("board");
                  setNewBoardDot(false);
                }
              }} />
            ))}
            {((busy && turns[turns.length - 1]?.speaker === "student") || reading) && (
              <Thinking key={reading ? "reading" : "thinking"} words={reading ? "Reading your problem on this device..." : ""} />
            )}
            {loaded && turns.length === 0 && (
              <div className="flex flex-wrap gap-2 pl-12">
                {suggestions(profile).map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-full border border-border bg-surface px-3 py-1.5 text-left text-sm hover:bg-surface-2">
                    {s}
                  </button>
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="shrink-0 border-t border-border p-2">
            <div className="no-scrollbar mb-2 flex gap-1 overflow-x-auto" role="radiogroup" aria-label="Teaching mode">
              <ModeChip label="Auto" on={mode === null} onClick={() => setMode(null)} title="Little Master decides" />
              {TEACHING_MODES.map((m) => (
                <ModeChip key={m} label={MODE_LABELS[m]} on={mode === m} onClick={() => setMode(m)} />
              ))}
            </div>
            {uploadError && <p className="mb-2 text-sm text-red-600 dark:text-red-400">{uploadError}</p>}
            {pdf && (
              <div className="mb-2 flex items-center gap-2 text-sm">
                <span className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5">
                  <FileText size={15} /> {pdf.name}
                </span>
                <button onClick={() => setPdf(null)} aria-label="Remove PDF" className="rounded-md p-1 hover:bg-surface-2">
                  <X size={16} />
                </button>
              </div>
            )}
            {image && (
              <div className="mb-2 flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image} alt="Attached problem or drawing" className="h-14 rounded-md border border-border" />
                <button onClick={() => setImage(null)} aria-label="Remove attachment" className="rounded-md p-1 hover:bg-surface-2">
                  <X size={16} />
                </button>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(input);
              }}
              className="flex items-end gap-2"
            >
              <button type="button" onClick={() => fileRef.current?.click()} aria-label="Upload a problem (photo or PDF)" title="Upload a problem: photo or PDF" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border hover:bg-surface-2">
                <ImagePlus size={18} />
              </button>
              <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { onPickFile(e.target.files?.[0]); e.target.value = ""; }} />
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
                rows={1}
                maxLength={8000}
                placeholder="Ask a doubt, or upload a problem..."
                aria-label="Your message"
                className="max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-border bg-surface px-3 py-2.5"
              />
              <button type="submit" disabled={busy || (!input.trim() && !image && !pdf)} aria-label="Send" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-akash text-white disabled:opacity-40">
                <Send size={18} />
              </button>
            </form>
          </div>
        </section>

        <section className={`${mobileTab === "board" ? "flex" : "hidden"} min-h-0 w-full flex-col p-3 md:flex md:flex-1`}>{boardPanel}</section>
      </div>
    </div>
  );
}

/** Three dots, and after a few seconds a word so a slow answer doesn't look like a broken one. */
function Thinking({ words }: { words: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="flex items-center gap-2 pl-12 text-sm text-muted" role="status" aria-label={words || "Little Master is thinking"}>
      <span className="typing-dot h-2 w-2 rounded-full bg-little" />
      <span className="typing-dot h-2 w-2 rounded-full bg-little" />
      <span className="typing-dot h-2 w-2 rounded-full bg-little" />
      {words || (slow && "Taking a little longer than usual...")}
    </div>
  );
}

function ModeChip({ label, on, onClick, title }: { label: string; on: boolean; onClick: () => void; title?: string }) {
  return (
    <button role="radio" aria-checked={on} onClick={onClick} title={title} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${on ? "border-akash bg-akash-soft font-medium text-akash" : "border-border text-muted hover:bg-surface-2"}`}>
      {label}
    </button>
  );
}

function Turn({ turn, streaming, onBoard }: { turn: StoredTurn; streaming: boolean; onBoard: (title: string) => void }) {
  if (turn.speaker === "student") {
    return (
      <div className="flex flex-col items-end gap-1">
        {turn.pdfName && (
          <span className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm">
            <FileText size={15} /> {turn.pdfName}
          </span>
        )}
        {turn.imageThumb && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={turn.imageThumb} alt="Your problem or drawing" className="max-h-32 rounded-lg border border-border" />
        )}
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-student-soft px-4 py-2.5">{turn.text}</div>
      </div>
    );
  }
  const p = PERSONA[turn.speaker];
  const boards: Board[] = turn.boards ?? [];
  return (
    <div className="flex gap-3">
      <PersonaAvatar speaker={turn.speaker} />
      <div className="min-w-0 max-w-[90%] space-y-2">
        <div className={`rounded-2xl rounded-tl-sm ${p.soft} px-4 py-2.5`}>
          <p className={`text-xs font-semibold ${p.text}`}>{p.name}</p>
          {turn.text ? <Markdown text={turn.text} /> : streaming ? <p className="text-muted">Preparing the lesson...</p> : null}
        </div>
        {boards.map((b, i) => (
          <button key={i} onClick={() => onBoard(b.title)} className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm hover:bg-surface-2">
            <span className="h-3 w-4 rounded-sm bg-board" aria-hidden /> On the board: {b.title}
          </button>
        ))}
        {turn.notes && (
          <p className="flex items-center gap-1.5 rounded-full bg-little-soft px-3 py-1 text-xs text-little" title={turn.notes}>
            <NotebookPen size={13} /> Little Master took class notes
          </p>
        )}
      </div>
    </div>
  );
}
