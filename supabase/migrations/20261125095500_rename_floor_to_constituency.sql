-- ═══════════════════════════════════════════════════════════
-- Rename voter `floor` -> `constituency` and
-- `eligible_floors` -> `eligible_constituencies`
-- (e.g. Block A, Floor 1 => "A1")
-- ═══════════════════════════════════════════════════════════

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'voters' and column_name = 'floor'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'voters' and column_name = 'constituency'
  ) then
    alter table public.voters rename column floor to constituency;
  else
    alter table if exists public.voters add column if not exists constituency text;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'guest_voters' and column_name = 'floor'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'guest_voters' and column_name = 'constituency'
  ) then
    alter table public.guest_voters rename column floor to constituency;
  else
    alter table if exists public.guest_voters add column if not exists constituency text;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'election_positions' and column_name = 'eligible_floors'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'election_positions' and column_name = 'eligible_constituencies'
  ) then
    alter table public.election_positions rename column eligible_floors to eligible_constituencies;
  else
    alter table if exists public.election_positions add column if not exists eligible_constituencies text[] not null default '{}';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'guest_election_positions' and column_name = 'eligible_floors'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'guest_election_positions' and column_name = 'eligible_constituencies'
  ) then
    alter table public.guest_election_positions rename column eligible_floors to eligible_constituencies;
  else
    alter table if exists public.guest_election_positions add column if not exists eligible_constituencies text[] not null default '{}';
  end if;
end $$;
