-- Study planner: one current plan per student, with the tasks they have ticked off.

create table public.study_plans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan jsonb not null,
  done text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.study_plans enable row level security;
alter table public.study_plans force row level security;
create policy study_plans_own_rows on public.study_plans for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.study_plans to authenticated;
