-- Rate limits shared by every server. Only the server's secret key can touch this: students and visitors have no
-- access at all, so nobody can use up someone else's turns. Keys hold a scrambled address, never the address itself.

create table public.rate_limits (
  key text primary key,
  used int not null,
  ends_at timestamptz not null
);

alter table public.rate_limits enable row level security;
alter table public.rate_limits force row level security;
revoke all on public.rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.rate_limits to service_role;

-- Takes `p_cost` turns and says whether they were within the limit. One statement, so two servers can't both take the last one.
create function public.take_turn(p_key text, p_limit int, p_seconds int, p_cost int default 1)
returns table (allowed boolean, retry_after int)
language plpgsql set search_path = '' as $$
begin
  -- Now and then, clear out windows that ended long ago.
  if random() < 0.01 then
    delete from public.rate_limits r where r.ends_at < now() - interval '1 day';
  end if;

  return query
  insert into public.rate_limits as r (key, used, ends_at)
  values (p_key, p_cost, now() + make_interval(secs => p_seconds))
  on conflict (key) do update set
    used = case when r.ends_at <= now() then excluded.used else r.used + excluded.used end,
    ends_at = case when r.ends_at <= now() then excluded.ends_at else r.ends_at end
  returning r.used <= p_limit, greatest(1, ceil(extract(epoch from r.ends_at - now())))::int;
end;
$$;

revoke all on function public.take_turn(text, int, int, int) from public, anon, authenticated;
grant execute on function public.take_turn(text, int, int, int) to service_role;
