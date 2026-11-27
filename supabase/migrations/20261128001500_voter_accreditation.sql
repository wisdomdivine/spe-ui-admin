-- ═══════════════════════════════════════════════════════════
-- Optional Email-Click Voter Accreditation (Normal & Guest)
-- ═══════════════════════════════════════════════════════════

alter table if exists public.elections
  add column if not exists require_accreditation boolean not null default false;

alter table if exists public.guest_elections
  add column if not exists require_accreditation boolean not null default false;

alter table if exists public.election_voter_assignments
  add column if not exists is_accredited boolean not null default false,
  add column if not exists accredited_at timestamptz,
  add column if not exists accreditation_token text default gen_random_uuid()::text;

update public.election_voter_assignments
set accreditation_token = gen_random_uuid()::text
where accreditation_token is null or accreditation_token = '';

alter table if exists public.election_voter_assignments
  alter column accreditation_token set not null,
  alter column accreditation_token set default gen_random_uuid()::text;

create unique index if not exists idx_election_voter_assignments_accreditation_token
  on public.election_voter_assignments (accreditation_token);

alter table if exists public.guest_election_voter_assignments
  add column if not exists is_accredited boolean not null default false,
  add column if not exists accredited_at timestamptz,
  add column if not exists accreditation_token text default gen_random_uuid()::text;

update public.guest_election_voter_assignments
set accreditation_token = gen_random_uuid()::text
where accreditation_token is null or accreditation_token = '';

alter table if exists public.guest_election_voter_assignments
  alter column accreditation_token set not null,
  alter column accreditation_token set default gen_random_uuid()::text;

create unique index if not exists idx_guest_election_voter_assignments_accreditation_token
  on public.guest_election_voter_assignments (accreditation_token);
