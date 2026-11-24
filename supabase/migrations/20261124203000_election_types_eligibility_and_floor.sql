-- ═══════════════════════════════════════════════════════════
-- Election Types, Position Eligibility (Level/Dept/Floor), and Voter Floor
-- ═══════════════════════════════════════════════════════════

alter table if exists voters
  add column if not exists floor text;

alter table if exists guest_voters
  add column if not exists floor text;

alter table if exists elections
  add column if not exists election_type text not null default 'executive';

alter table if exists elections
  drop constraint if exists elections_election_type_check;
alter table if exists elections
  add constraint elections_election_type_check
  check (election_type in ('executive', 'legislative', 'both'));

alter table if exists guest_elections
  add column if not exists election_type text not null default 'executive';

alter table if exists guest_elections
  drop constraint if exists guest_elections_election_type_check;
alter table if exists guest_elections
  add constraint guest_elections_election_type_check
  check (election_type in ('executive', 'legislative', 'both'));

alter table if exists election_positions
  add column if not exists position_type text not null default 'executive',
  add column if not exists eligible_levels text[] not null default '{}',
  add column if not exists eligible_departments text[] not null default '{}',
  add column if not exists eligible_floors text[] not null default '{}';

alter table if exists election_positions
  drop constraint if exists election_positions_position_type_check;
alter table if exists election_positions
  add constraint election_positions_position_type_check
  check (position_type in ('executive', 'legislative'));

alter table if exists guest_election_positions
  add column if not exists position_type text not null default 'executive',
  add column if not exists eligible_levels text[] not null default '{}',
  add column if not exists eligible_departments text[] not null default '{}',
  add column if not exists eligible_floors text[] not null default '{}';

alter table if exists guest_election_positions
  drop constraint if exists guest_election_positions_position_type_check;
alter table if exists guest_election_positions
  add constraint guest_election_positions_position_type_check
  check (position_type in ('executive', 'legislative'));
