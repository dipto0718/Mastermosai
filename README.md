# Mastermosai AI

AI tutor cum mentor. Your Personal AI Mentor for Lifelong Learning. **Free for every student**: no plans, no payments.

Students meet two characters: **Little Master**, the guide who talks to them first and takes class notes, and **Akash Master**, the teacher who explains, solves and draws on a chalkboard.

## Run it

```bash
npm install
cp .env.example .env.local   # then add an AI key (see below)
npm run dev
```

Open http://localhost:3000. Without an AI key the classroom and planner say they aren't connected. Supabase is optional and adds accounts.

## Which AI runs the teachers

| `AI_PROVIDER` | Key | Use it for |
|---|---|---|
| `claude` (default) | `ANTHROPIC_API_KEY` | Real students |
| `nvidia` | `NVIDIA_API_KEY` from build.nvidia.com | Free testing only |

NVIDIA's trial terms allow internal testing and evaluation, not production, and forbid sending personal data. In NVIDIA mode the app leaves out the student's name and school, shows a test-mode notice, and refuses to run in a production build (`npm run build && npm start`) unless `NVIDIA_PRODUCTION_LICENSED=1`. What a tester types or uploads is still sent as it is. PDFs are sent as images of their first 5 pages.

NVIDIA delivers tool calls in one piece, so in NVIDIA mode the model writes each board as a tagged block inside its text, which does stream, and the app draws it live (`src/lib/ai/nvidia.ts`). Thinking is off and temperature is 0.2 by default: thinking adds 10 to 40 seconds per answer, and the default temperature garbles Bengali. Pictures outside the exact set are drawn freehand and are rough on this model. If a request gets no answer within 7 seconds it is sent once more and the first answer wins.

## Features

- **Classroom**: ask any doubt; Little Master routes it, Akash Master teaches and **solves it live on the chalkboard**, element by element as he draws.
- **Exact pictures**: graphs and twelve school diagrams (refraction, reflection, lenses, circuits, triangles, number lines, the eye, plant and animal cells, atoms) are calculated and drawn by the app, with labels in English, Hindi or Bengali. The teacher only names the picture and its values.
- **Upload a problem**: a photo (camera or gallery) or a PDF worksheet; Akash Master restates it, then solves it on the board. If the AI can't open pictures, the app reads the printed text on the student's own device and lets them correct it before sending.
- **My board**: draw your own working and send it for checking.
- **Study planner** (`/planner`): a 7- or 14-day plan built around your exam, daily time and weak spots; tick tasks off, or press "Start in class" to open the task in the classroom.
- **AI Brain**: Little Master's class notes shape every next lesson. A success is recorded only when the student's own words show it; otherwise the note says the topic was taught.

## Checks

```bash
npm run typecheck
npm run lint
npm test          # unit tests, the classroom against simulated Claude and NVIDIA APIs, the database on real PostgreSQL
npm run build
```

## How a turn works (`POST /api/guide`, NDJSON stream)

1. **Route**: Little Master (Claude Opus 5.5, low effort, structured output) reads the message, the last 12 turns and the learner profile, and either answers or briefs Akash Master.
2. **Teach**: Akash Master (Claude Opus 5.5, high effort, streamed) teaches. The `draw_on_whiteboard` input streams in (eager input streaming) and the board is drawn live, showing only elements that are complete and individually valid; the whole board is validated with zod at the end, and an invalid one is withdrawn and returned to him as an error (up to 4 rounds).
3. **Take notes**: Little Master writes a one-line summary and up to 3 AI Brain memories, merged by kind + subject + topic.
4. **Save**: signed-in turns go to Supabase; guest turns stay in the browser.

Persona prompts carry no per-student data, so they cache across students; the learner context is a second cached block; the per-turn briefing is a mid-conversation system message. Refusals fall back server-side (`fallbacks: "default"`).

## Layout

- `src/lib/ai/`: the shared AI interface and its two connections, Claude and NVIDIA
- `src/lib/personas/`: prompts, mediator (the classroom turn), planner
- `src/lib/whiteboard.ts`: board schema, repair and validation, tool description
- `src/lib/graph.ts`, `src/lib/figures.ts`: exact graphs and diagrams; `src/lib/pictures.ts`: which questions must have one
- `src/lib/memory.ts`: merging class notes and checking them against what the student said
- `src/lib/read-attachment.ts`: reads photos and PDFs in the browser when the AI can't
- `src/components/whiteboard/`: teacher board player, student canvas
- `src/app/`: landing, `/onboarding`, `/classroom`, `/planner`, `/login`, API routes (`/api/guide`, `/api/plan`, `/api/profile`, `/api/status`), `/auth/callback`
- `supabase/migrations/`: twelve tables, Row Level Security on all, ownership triggers

## Supabase setup

Create a project, run the files in `supabase/migrations/` in order, enable Google and email (magic link) providers, add `http://localhost:3000/auth/callback` (and your production URL) to the redirect allow-list, then set the two `NEXT_PUBLIC_SUPABASE_*` variables.

## Keeping it safe and steady

- **Rate limits** (`src/lib/rate-limit.ts`): a student may ask 10 questions a minute and 200 a day; guests are counted by network address, with three times the room because a school shares one. `RATE_LIMIT_WHOLE_SITE_PER_DAY` caps what a day can cost. Each server counts in memory; with `SUPABASE_SECRET_KEY` and migration `0003` they share one count. Addresses are scrambled before they are used.
- **Time limits** (`src/lib/time-limits.ts`): a whole lesson, each short answer, silence in the middle of a lesson, and every database call.
- **Security headers** (`next.config.ts`): a content security policy, no framing, HTTPS only, and no camera, microphone or location. Requests from other websites are refused.
- **Logs** (`src/lib/log.ts`): one JSON line per event. `turn` has the waiting times (`firstReplyMs`, `firstChalkMs`, `totalMs`) and how the lesson ended. Never log what a student wrote.

## Going live on Vercel

1. In Vercel, import this repository. It needs no build settings.
2. Add the environment variables: `AI_PROVIDER=claude` and `ANTHROPIC_API_KEY`. The teachers run on Claude Opus 5.5 unless `AKASH_MASTER_MODEL`, `LITTLE_MASTER_MODEL` or `PLANNER_MODEL` say otherwise. NVIDIA's free key does not work on a live site.
3. Set `RATE_LIMIT_WHOLE_SITE_PER_DAY`, and a monthly spending limit in the Claude Console, before sharing the link.
4. Optional, for accounts: the two `NEXT_PUBLIC_SUPABASE_*` variables and `SUPABASE_SECRET_KEY`, after running all the migrations. Add `https://<your site>/auth/callback` to the redirect allow-list in Supabase.
5. Deploy. Every push to `main` then updates the site by itself.

## Still to do before a public launch

- Akash Master's personal touches (his sayings, values, story) in `src/lib/personas/prompts.ts`
- A privacy policy, and parental consent for under-18s
- First live run with a real API key; check `cache_read_input_tokens` once live
