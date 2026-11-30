-- Optional Vote Submission Confirmation Email Receipt (Normal & Guest)

alter table if exists public.elections
  add column if not exists send_vote_receipt boolean not null default false;

alter table if exists public.guest_elections
  add column if not exists send_vote_receipt boolean not null default false;

create sequence if not exists public.vote_receipt_serial_seq
  as bigint
  increment by 1
  minvalue 10001
  start with 10001
  no cycle;

create or replace function public.next_vote_receipt_serial()
returns bigint
language sql
security definer
set search_path = public
as $$
  select nextval('public.vote_receipt_serial_seq');
$$;

grant execute on function public.next_vote_receipt_serial() to service_role;
