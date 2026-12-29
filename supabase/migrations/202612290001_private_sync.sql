-- Optional, invitation-only sync. Supabase Auth email OTP, disable public signups.
create table public.attendwise_backups (
  owner uuid primary key default auth.uid() references auth.users on delete cascade,
  revision uuid not null default gen_random_uuid(),
  saved_at timestamptz not null default now(),
  payload text not null check (octet_length(payload) between 20 and 6000000)
);
create table public.attendwise_classes (
  owner uuid primary key default auth.uid() references auth.users on delete cascade,
  code uuid unique not null default gen_random_uuid(),
  snapshot text not null check (octet_length(snapshot) between 8 and 16004)
);
alter table public.attendwise_backups enable row level security;
alter table public.attendwise_classes enable row level security;
revoke all on public.attendwise_backups,public.attendwise_classes from anon,authenticated;
grant select,insert,update,delete on public.attendwise_backups,public.attendwise_classes to authenticated;
create policy owner_only on public.attendwise_backups for all to authenticated
  using ((select auth.uid())=owner) with check ((select auth.uid())=owner);
create policy class_owner on public.attendwise_classes for all to authenticated
  using ((select auth.uid())=owner) with check ((select auth.uid())=owner);

-- A class code is a read-only capability. Never expose the owner or list all classes.
create function public.attendwise_schedule(invite uuid) returns text
language sql stable security definer set search_path = ''
as $$ select snapshot from public.attendwise_classes where code=invite $$;
revoke all on function public.attendwise_schedule(uuid) from public;
grant execute on function public.attendwise_schedule(uuid) to anon,authenticated;
