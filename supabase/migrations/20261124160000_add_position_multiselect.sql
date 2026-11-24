-- ═══════════════════════════════════════════════════════════
-- Multi-Select Support per Position (Standard & Guest Elections)
-- ═══════════════════════════════════════════════════════════

-- 1. Add multi-select configuration columns to election_positions
alter table if exists election_positions
  add column if not exists allow_multiple boolean not null default false,
  add column if not exists min_selections integer not null default 1,
  add column if not exists max_selections integer not null default 1;

alter table if exists election_positions
  drop constraint if exists election_positions_selections_check;
alter table if exists election_positions
  add constraint election_positions_selections_check
  check (min_selections >= 0 and max_selections >= 1 and min_selections <= max_selections);

-- 2. Add multi-select configuration columns to guest_election_positions
alter table if exists guest_election_positions
  add column if not exists allow_multiple boolean not null default false,
  add column if not exists min_selections integer not null default 1,
  add column if not exists max_selections integer not null default 1;

alter table if exists guest_election_positions
  drop constraint if exists guest_election_positions_selections_check;
alter table if exists guest_election_positions
  add constraint guest_election_positions_selections_check
  check (min_selections >= 0 and max_selections >= 1 and min_selections <= max_selections);
