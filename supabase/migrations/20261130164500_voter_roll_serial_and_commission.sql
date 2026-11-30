-- Store per-election ballot serial on voter assignments (secret from ballot choices)
-- and add separate electoral_commission_name on guest_branding.

alter table if exists public.election_voter_assignments
  add column if not exists vote_serial integer;

alter table if exists public.guest_election_voter_assignments
  add column if not exists vote_serial integer;

create index if not exists idx_eva_election_vote_serial
  on public.election_voter_assignments (election_id, vote_serial)
  where has_voted = true;

create index if not exists idx_geva_election_vote_serial
  on public.guest_election_voter_assignments (election_id, vote_serial)
  where has_voted = true;

-- Backfill vote_serial for existing voted assignments chronologically per election
with ranked_reg as (
  select
    id,
    row_number() over (
      partition by election_id
      order by voted_at asc nulls last, created_at asc, id asc
    )::integer as rn
  from public.election_voter_assignments
  where has_voted = true
    and vote_serial is null
)
update public.election_voter_assignments eva
set vote_serial = ranked_reg.rn
from ranked_reg
where eva.id = ranked_reg.id;

with ranked_guest as (
  select
    id,
    row_number() over (
      partition by election_id
      order by voted_at asc nulls last, created_at asc, id asc
    )::integer as rn
  from public.guest_election_voter_assignments
  where has_voted = true
    and vote_serial is null
)
update public.guest_election_voter_assignments geva
set vote_serial = ranked_guest.rn
from ranked_guest
where geva.id = ranked_guest.id;

-- Add dedicated electoral_commission_name column to guest_branding
alter table if exists public.guest_branding
  add column if not exists electoral_commission_name text not null default '';

-- Preserve existing custom commission name if previously entered under email_sender_name
update public.guest_branding
set electoral_commission_name = trim(email_sender_name)
where trim(coalesce(electoral_commission_name, '')) = ''
  and trim(coalesce(email_sender_name, '')) <> ''
  and lower(trim(email_sender_name)) <> 'sems';

-- Update submit_election_ballot RPC to store vote_serial on election_voter_assignments
create or replace function public.submit_election_ballot(
  p_election_id uuid,
  p_voter_id uuid,
  p_votes jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_open boolean;
  v_require_accreditation boolean;
  v_assignment_id uuid;
  v_has_voted boolean;
  v_is_accredited boolean;
  v_voter_level text;
  v_voter_dept text;
  v_voter_constituency text;
  v_item jsonb;
  v_pos record;
  v_is_eligible boolean;
  v_total_rows int;
  v_null_rows int;
  v_distinct_cands int;
  v_cand_count int;
  v_eff_min int;
  v_eff_max int;
  v_invalid_pos_count int;
  v_invalid_cand_count int;
  v_ballot_serial int;
begin
  -- 1. Verify election exists and is open
  select is_open, coalesce(require_accreditation, false)
  into v_is_open, v_require_accreditation
  from elections
  where id = p_election_id;

  if v_is_open is null then
    return jsonb_build_object('success', false, 'error', 'Election not found.');
  end if;

  if not v_is_open then
    return jsonb_build_object('success', false, 'error', 'This election is not open for voting.');
  end if;

  -- 2. Lock voter assignment row FOR UPDATE to prevent concurrent double-voting
  select id, has_voted, coalesce(is_accredited, false)
  into v_assignment_id, v_has_voted, v_is_accredited
  from election_voter_assignments
  where election_id = p_election_id and voter_id = p_voter_id
  for update;

  if v_assignment_id is null then
    return jsonb_build_object('success', false, 'error', 'You are not eligible to vote in this election.');
  end if;

  if v_require_accreditation and not v_is_accredited then
    return jsonb_build_object('success', false, 'error', 'You have not completed accreditation for this election. Please click the accreditation link sent to your email.');
  end if;

  if v_has_voted then
    return jsonb_build_object('success', false, 'error', 'You have already voted in this election.');
  end if;

  -- Fetch voter constituency profile (level, department, constituency)
  select level, department, constituency
  into v_voter_level, v_voter_dept, v_voter_constituency
  from voters
  where id = p_voter_id;

  if p_votes is null or jsonb_typeof(p_votes) <> 'array' then
    return jsonb_build_object('success', false, 'error', 'Invalid ballot payload.');
  end if;

  -- 3. Verify all submitted position_ids belong to this election
  select count(*) into v_invalid_pos_count
  from jsonb_array_elements(p_votes) as elem
  where not exists (
    select 1 from election_positions ep
    where ep.id = (elem->>'position_id')::uuid
      and ep.election_id = p_election_id
  );

  if v_invalid_pos_count > 0 then
    return jsonb_build_object('success', false, 'error', 'Ballot contains an invalid position.');
  end if;

  -- 4. Verify all non-null candidate_ids belong to their submitted position & election
  select count(*) into v_invalid_cand_count
  from jsonb_array_elements(p_votes) as elem
  where nullif(elem->>'candidate_id', '') is not null
    and not exists (
      select 1 from election_candidates ec
      where ec.id = nullif(elem->>'candidate_id', '')::uuid
        and ec.position_id = (elem->>'position_id')::uuid
        and ec.election_id = p_election_id
    );

  if v_invalid_cand_count > 0 then
    return jsonb_build_object('success', false, 'error', 'Ballot contains an invalid candidate selection.');
  end if;

  -- 5. Validate eligibility + min/max & duplicate rules per configured position
  for v_pos in
    select
      id, title, allow_multiple, min_selections, max_selections,
      coalesce(eligible_levels, '{}') as eligible_levels,
      coalesce(eligible_departments, '{}') as eligible_departments,
      coalesce(eligible_constituencies, '{}') as eligible_constituencies
    from election_positions
    where election_id = p_election_id
  loop
    v_is_eligible :=
      (cardinality(v_pos.eligible_levels) = 0 or exists (
        select 1 from unnest(v_pos.eligible_levels) as el
        where lower(trim(el)) = lower(trim(coalesce(v_voter_level, '')))
      ))
      and (cardinality(v_pos.eligible_departments) = 0 or exists (
        select 1 from unnest(v_pos.eligible_departments) as ed
        where lower(trim(ed)) = lower(trim(coalesce(v_voter_dept, '')))
      ))
      and (cardinality(v_pos.eligible_constituencies) = 0 or exists (
        select 1 from unnest(v_pos.eligible_constituencies) as ec
        where lower(trim(ec)) = lower(trim(coalesce(v_voter_constituency, '')))
      ));

    select
      count(*),
      count(*) filter (where nullif(elem->>'candidate_id', '') is null),
      count(distinct nullif(elem->>'candidate_id', ''))
    into v_total_rows, v_null_rows, v_distinct_cands
    from jsonb_array_elements(p_votes) as elem
    where (elem->>'position_id')::uuid = v_pos.id;

    if not v_is_eligible then
      if v_total_rows > 0 then
        return jsonb_build_object('success', false, 'error', 'You are not eligible to vote for ' || v_pos.title || '.');
      end if;
      continue;
    end if;

    if not coalesce(v_pos.allow_multiple, false) then
      if v_total_rows <> 1 then
        return jsonb_build_object('success', false, 'error', 'Please select exactly 1 option for ' || v_pos.title || '.');
      end if;
    else
      if v_null_rows > 0 then
        return jsonb_build_object('success', false, 'error', 'Invalid empty candidate choice for ' || v_pos.title || '.');
      end if;
      if v_distinct_cands <> v_total_rows then
        return jsonb_build_object('success', false, 'error', 'Duplicate candidate selections are not allowed for ' || v_pos.title || '.');
      end if;

      select count(*) into v_cand_count
      from election_candidates
      where election_id = p_election_id and position_id = v_pos.id;

      v_eff_max := case when v_cand_count > 0 then least(greatest(coalesce(v_pos.max_selections, 1), 1), v_cand_count) else greatest(coalesce(v_pos.max_selections, 1), 1) end;
      v_eff_min := least(greatest(coalesce(v_pos.min_selections, 1), 0), v_eff_max);

      if v_total_rows < v_eff_min then
        return jsonb_build_object('success', false, 'error', 'Please select at least ' || v_eff_min || ' candidate(s) for ' || v_pos.title || '.');
      end if;
      if v_total_rows > v_eff_max then
        return jsonb_build_object('success', false, 'error', 'You can select at most ' || v_eff_max || ' candidate(s) for ' || v_pos.title || '.');
      end if;
    end if;
  end loop;

  -- 6. Atomically allocate sequential ballot number for this election
  update elections
  set vote_receipt_counter = coalesce(vote_receipt_counter, 0) + 1
  where id = p_election_id
  returning vote_receipt_counter into v_ballot_serial;

  -- 7. Mark voter assignment as voted with serial number and timestamp (no ballot choices linked)
  update election_voter_assignments
  set has_voted = true,
      voted_at = timezone('utc'::text, now()),
      vote_serial = v_ballot_serial
  where id = v_assignment_id;

  -- 8. Bulk insert anonymous votes (no voter_id, no vote_serial)
  for v_item in select * from jsonb_array_elements(p_votes)
  loop
    insert into election_votes (election_id, position_id, candidate_id)
    values (
      p_election_id,
      (v_item->>'position_id')::uuid,
      nullif(v_item->>'candidate_id', '')::uuid
    );
  end loop;

  return jsonb_build_object('success', true, 'serial_number', v_ballot_serial);
exception
  when others then
    return jsonb_build_object('success', false, 'error', SQLERRM);
end;
$$;

grant execute on function public.submit_election_ballot(uuid, uuid, jsonb) to service_role;

-- Update submit_guest_election_ballot RPC to store vote_serial on guest_election_voter_assignments
create or replace function public.submit_guest_election_ballot(
  p_election_id uuid,
  p_voter_id uuid,
  p_votes jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_open boolean;
  v_require_accreditation boolean;
  v_assignment_id uuid;
  v_has_voted boolean;
  v_is_accredited boolean;
  v_voter_level text;
  v_voter_dept text;
  v_voter_constituency text;
  v_item jsonb;
  v_pos record;
  v_is_eligible boolean;
  v_total_rows int;
  v_null_rows int;
  v_distinct_cands int;
  v_cand_count int;
  v_eff_min int;
  v_eff_max int;
  v_invalid_pos_count int;
  v_invalid_cand_count int;
  v_ballot_serial int;
begin
  -- 1. Verify guest election exists and is open
  select is_open, coalesce(require_accreditation, false)
  into v_is_open, v_require_accreditation
  from guest_elections
  where id = p_election_id;

  if v_is_open is null then
    return jsonb_build_object('success', false, 'error', 'Election not found.');
  end if;

  if not v_is_open then
    return jsonb_build_object('success', false, 'error', 'This election is not open for voting.');
  end if;

  -- 2. Lock voter assignment row FOR UPDATE to prevent concurrent double-voting
  select id, has_voted, coalesce(is_accredited, false)
  into v_assignment_id, v_has_voted, v_is_accredited
  from guest_election_voter_assignments
  where election_id = p_election_id and voter_id = p_voter_id
  for update;

  if v_assignment_id is null then
    return jsonb_build_object('success', false, 'error', 'You are not eligible to vote in this election.');
  end if;

  if v_require_accreditation and not v_is_accredited then
    return jsonb_build_object('success', false, 'error', 'You have not completed accreditation for this election. Please click the accreditation link sent to your email.');
  end if;

  if v_has_voted then
    return jsonb_build_object('success', false, 'error', 'You have already voted in this election.');
  end if;

  -- Fetch guest voter constituency profile (level, department, constituency)
  select level, department, constituency
  into v_voter_level, v_voter_dept, v_voter_constituency
  from guest_voters
  where id = p_voter_id;

  if p_votes is null or jsonb_typeof(p_votes) <> 'array' then
    return jsonb_build_object('success', false, 'error', 'Invalid ballot payload.');
  end if;

  -- 3. Verify all submitted position_ids belong to this election
  select count(*) into v_invalid_pos_count
  from jsonb_array_elements(p_votes) as elem
  where not exists (
    select 1 from guest_election_positions ep
    where ep.id = (elem->>'position_id')::uuid
      and ep.election_id = p_election_id
  );

  if v_invalid_pos_count > 0 then
    return jsonb_build_object('success', false, 'error', 'Ballot contains an invalid position.');
  end if;

  -- 4. Verify all non-null candidate_ids belong to their submitted position & election
  select count(*) into v_invalid_cand_count
  from jsonb_array_elements(p_votes) as elem
  where nullif(elem->>'candidate_id', '') is not null
    and not exists (
      select 1 from guest_election_candidates ec
      where ec.id = nullif(elem->>'candidate_id', '')::uuid
        and ec.position_id = (elem->>'position_id')::uuid
        and ec.election_id = p_election_id
    );

  if v_invalid_cand_count > 0 then
    return jsonb_build_object('success', false, 'error', 'Ballot contains an invalid candidate selection.');
  end if;

  -- 5. Validate eligibility + min/max & duplicate rules per configured position
  for v_pos in
    select
      id, title, allow_multiple, min_selections, max_selections,
      coalesce(eligible_levels, '{}') as eligible_levels,
      coalesce(eligible_departments, '{}') as eligible_departments,
      coalesce(eligible_constituencies, '{}') as eligible_constituencies
    from guest_election_positions
    where election_id = p_election_id
  loop
    v_is_eligible :=
      (cardinality(v_pos.eligible_levels) = 0 or exists (
        select 1 from unnest(v_pos.eligible_levels) as el
        where lower(trim(el)) = lower(trim(coalesce(v_voter_level, '')))
      ))
      and (cardinality(v_pos.eligible_departments) = 0 or exists (
        select 1 from unnest(v_pos.eligible_departments) as ed
        where lower(trim(ed)) = lower(trim(coalesce(v_voter_dept, '')))
      ))
      and (cardinality(v_pos.eligible_constituencies) = 0 or exists (
        select 1 from unnest(v_pos.eligible_constituencies) as ec
        where lower(trim(ec)) = lower(trim(coalesce(v_voter_constituency, '')))
      ));

    select
      count(*),
      count(*) filter (where nullif(elem->>'candidate_id', '') is null),
      count(distinct nullif(elem->>'candidate_id', ''))
    into v_total_rows, v_null_rows, v_distinct_cands
    from jsonb_array_elements(p_votes) as elem
    where (elem->>'position_id')::uuid = v_pos.id;

    if not v_is_eligible then
      if v_total_rows > 0 then
        return jsonb_build_object('success', false, 'error', 'You are not eligible to vote for ' || v_pos.title || '.');
      end if;
      continue;
    end if;

    if not coalesce(v_pos.allow_multiple, false) then
      if v_total_rows <> 1 then
        return jsonb_build_object('success', false, 'error', 'Please select exactly 1 option for ' || v_pos.title || '.');
      end if;
    else
      if v_null_rows > 0 then
        return jsonb_build_object('success', false, 'error', 'Invalid empty candidate choice for ' || v_pos.title || '.');
      end if;
      if v_distinct_cands <> v_total_rows then
        return jsonb_build_object('success', false, 'error', 'Duplicate candidate selections are not allowed for ' || v_pos.title || '.');
      end if;

      select count(*) into v_cand_count
      from guest_election_candidates
      where election_id = p_election_id and position_id = v_pos.id;

      v_eff_max := case when v_cand_count > 0 then least(greatest(coalesce(v_pos.max_selections, 1), 1), v_cand_count) else greatest(coalesce(v_pos.max_selections, 1), 1) end;
      v_eff_min := least(greatest(coalesce(v_pos.min_selections, 1), 0), v_eff_max);

      if v_total_rows < v_eff_min then
        return jsonb_build_object('success', false, 'error', 'Please select at least ' || v_eff_min || ' candidate(s) for ' || v_pos.title || '.');
      end if;
      if v_total_rows > v_eff_max then
        return jsonb_build_object('success', false, 'error', 'You can select at most ' || v_eff_max || ' candidate(s) for ' || v_pos.title || '.');
      end if;
    end if;
  end loop;

  -- 6. Atomically allocate sequential ballot number for this guest election
  update guest_elections
  set vote_receipt_counter = coalesce(vote_receipt_counter, 0) + 1
  where id = p_election_id
  returning vote_receipt_counter into v_ballot_serial;

  -- 7. Mark voter assignment as voted with serial number and timestamp (no ballot choices linked)
  update guest_election_voter_assignments
  set has_voted = true,
      voted_at = timezone('utc'::text, now()),
      vote_serial = v_ballot_serial
  where id = v_assignment_id;

  -- 8. Bulk insert anonymous guest votes (no voter_id, no vote_serial)
  for v_item in select * from jsonb_array_elements(p_votes)
  loop
    insert into guest_election_ballots (election_id, position_id, candidate_id)
    values (
      p_election_id,
      (v_item->>'position_id')::uuid,
      nullif(v_item->>'candidate_id', '')::uuid
    );
  end loop;

  return jsonb_build_object('success', true, 'serial_number', v_ballot_serial);
exception
  when others then
    return jsonb_build_object('success', false, 'error', SQLERRM);
end;
$$;

grant execute on function public.submit_guest_election_ballot(uuid, uuid, jsonb) to service_role;
