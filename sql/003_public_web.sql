-- Server-only controls for the public web app. Existing journal rows keep a null token hash.
alter table public.journal_sessions add column if not exists web_token_hash text;
create unique index if not exists journal_web_token_hash_idx
  on public.journal_sessions (web_token_hash) where web_token_hash is not null;

create table if not exists public.atlas_web_usage (
  utc_day date primary key,
  minute_bucket timestamptz not null,
  calls_in_minute integer not null,
  microdollars bigint not null check (microdollars >= 0)
);
alter table public.atlas_web_usage enable row level security;
revoke all on public.atlas_web_usage from public, anon, authenticated;
grant select, insert, update on public.atlas_web_usage to service_role;

-- Reserve the maximum before contacting the provider. One row serializes concurrent reservations.
create or replace function public.atlas_reserve_web_call(amount integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  bucket timestamptz := date_trunc('minute', statement_timestamp());
  today date := (bucket at time zone 'UTC')::date;
begin
  if amount is null or amount <= 0 or amount > 1000000 then return false; end if;
  insert into public.atlas_web_usage as u values (today, bucket, 1, amount)
  on conflict (utc_day) do update
    set minute_bucket = greatest(u.minute_bucket, excluded.minute_bucket),
        calls_in_minute = case when u.minute_bucket < excluded.minute_bucket then 1 else u.calls_in_minute + 1 end,
        microdollars = u.microdollars + excluded.microdollars
    where u.microdollars + excluded.microdollars <= 1000000
      and (u.minute_bucket < excluded.minute_bucket or u.calls_in_minute < 40);
  return found;
end;
$$;
revoke all on function public.atlas_reserve_web_call(integer) from public, anon, authenticated;
grant execute on function public.atlas_reserve_web_call(integer) to service_role;
