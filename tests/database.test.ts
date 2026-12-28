import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

/** Runs the real Supabase migrations on a real PostgreSQL (in memory), with Supabase's auth pieces stood in. */

const RIYA = "11111111-1111-1111-1111-111111111111";
const ARJUN = "22222222-2222-2222-2222-222222222222";
let db: PGlite;

/** Runs a query the way Supabase does for a signed-in student: as `authenticated`, with their id in the token. */
async function as<T = Record<string, unknown>>(user: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user]);
    await tx.exec("set local role authenticated");
    return (await tx.query<T>(sql, params)).rows;
  });
}

async function newClass(user: string): Promise<string> {
  return (await as<{ id: string }>(user, "insert into conversations (user_id) values ($1) returning id", [user]))[0].id;
}
async function say(user: string, conversation: string, speaker = "student"): Promise<string> {
  return (await as<{ id: string }>(user, "insert into messages (conversation_id, user_id, speaker, content) values ($1, $2, $3, 'hi') returning id", [conversation, user, speaker]))[0].id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    grant usage on schema public to service_role;
  `);
  // PGlite has gen_random_uuid built in, which is all the schema uses pgcrypto for.
  const first = fs.readFileSync("supabase/migrations/0001_init.sql", "utf8").replace(/create extension if not exists pgcrypto;/, "");
  await db.exec(first);
  await db.exec(fs.readFileSync("supabase/migrations/0002_study_plans.sql", "utf8"));
  await db.exec(fs.readFileSync("supabase/migrations/0003_rate_limits.sql", "utf8"));
  await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, '{\"full_name\":\"Riya\"}'), ($2, '{}')", [RIYA, ARJUN]);
}, 60_000);

describe("database setup", () => {
  it("makes a profile for every new account", async () => {
    expect(await as(RIYA, "select display_name from profiles")).toEqual([{ display_name: "Riya" }]);
  });

  it("protects every table with row level security", async () => {
    const { rows } = await db.query<{ relname: string }>(
      "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not (relrowsecurity and relforcerowsecurity)",
    );
    expect(rows).toEqual([]);
    const { rows: count } = await db.query<{ n: number }>("select count(*)::int n from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'");
    expect(count[0].n).toBe(12);
  });

  it("shows each student only their own rows", async () => {
    const room = await newClass(RIYA);
    await say(RIYA, room);
    await as(RIYA, "insert into study_plans (user_id, plan) values ($1, '{}')", [RIYA]);
    for (const table of ["conversations", "messages", "study_plans"]) {
      expect((await as(RIYA, `select 1 from ${table}`)).length, table).toBeGreaterThan(0);
      expect(await as(ARJUN, `select 1 from ${table}`), table).toEqual([]);
    }
    expect(await as(ARJUN, "update study_plans set plan = '{\"x\":1}' returning 1")).toEqual([]);
    expect(await as(ARJUN, "delete from conversations returning 1")).toEqual([]);
  });

  it("refuses rows written in another student's name or class", async () => {
    const room = await newClass(RIYA);
    await expect(as(ARJUN, "insert into conversations (user_id) values ($1)", [RIYA])).rejects.toThrow(/row-level security/);
    await expect(say(ARJUN, room)).rejects.toThrow(/does not belong to this student/);
  });

  it("links a board only to Akash Master's message in the same class", async () => {
    const room = await newClass(RIYA);
    const add = (message: string) =>
      as(RIYA, "insert into whiteboards (message_id, conversation_id, user_id, title, scene) values ($1, $2, $3, 't', '{}') returning title", [message, room, RIYA]);
    expect(await add(await say(RIYA, room, "akash_master"))).toEqual([{ title: "t" }]);
    await expect(add(await say(RIYA, room, "student"))).rejects.toThrow(/Akash Master/);
  });

  it("keeps one memory per topic, whatever the capital letters", async () => {
    const add = (topic: string) => as(RIYA, "insert into learner_memories (user_id, kind, subject, topic, fact, confidence) values ($1, 'weakness', 'Maths', $2, 'f', 0.5)", [RIYA, topic]);
    await add("Fractions");
    await expect(add("fractions")).rejects.toThrow(/unique/);
  });

  it("gives visitors who aren't signed in nothing", async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.exec("set local role anon");
        return tx.query("select * from profiles");
      }),
    ).rejects.toThrow(/permission denied/);
  });

  it("counts turns for the server, and starts again when the time is up", async () => {
    const take = (cost = 1) =>
      db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        return (await tx.query<{ allowed: boolean; retry_after: number }>("select * from take_turn('guest:x', 3, 60, $1)", [cost])).rows[0];
      });
    expect(await take(2)).toEqual({ allowed: true, retry_after: 60 });
    expect((await take()).allowed).toBe(true);
    expect((await take()).allowed).toBe(false);
    await db.query("update rate_limits set ends_at = now() - interval '1 second'");
    expect((await take()).allowed).toBe(true);
  });

  it("keeps students and visitors away from the turn counter", async () => {
    await expect(as(RIYA, "select * from take_turn('user:someone-else', 1, 60, 1000)")).rejects.toThrow(/permission denied/);
    await expect(as(RIYA, "select * from rate_limits")).rejects.toThrow(/permission denied/);
  });

  it("removes everything when an account is deleted", async () => {
    await db.query("delete from auth.users where id = $1", [RIYA]);
    for (const table of ["profiles", "conversations", "messages", "whiteboards", "learner_memories", "study_plans"]) {
      expect((await db.query(`select 1 from ${table}`)).rows.length, table).toBe(table === "profiles" ? 1 : 0);
    }
  });
});
