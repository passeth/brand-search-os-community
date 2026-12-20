-- Results measured outside the app with scripts/treg-measure.ts and imported as a file.
-- They have their own table, so they are never counted together with pasted or API answers in
-- seo_observations. The app never receives or stores a Treg key.
create table public.seo_measurements(
 id uuid primary key default gen_random_uuid(),
 brand_id uuid not null references public.seo_brands(id) on delete cascade,
 source text not null default 'treg' check(source='treg'),
 run_id text not null check(run_id ~ '^[a-z0-9-]{8,64}$'),
 content_hash text not null check(content_hash ~ '^[0-9a-f]{64}$'),
 finished_at timestamptz not null,
 payload jsonb not null check(
  jsonb_typeof(payload)='object'
  and payload->>'format' is not distinct from 'brand-search-os.treg-measurement'
  and payload->>'run_id' is not distinct from run_id
  and octet_length(payload::text)<=2097152),
 imported_by uuid default auth.uid() references auth.users(id) on delete set null,
 imported_at timestamptz not null default now(),
 unique(brand_id,run_id)
);
create index seo_measurements_recent on public.seo_measurements(brand_id,finished_at desc);
alter table public.seo_measurements enable row level security;
create policy "Members only" on public.seo_measurements for all to authenticated
 using(exists(select 1 from public.seo_members where user_id=(select auth.uid())))
 with check(exists(select 1 from public.seo_members where user_id=(select auth.uid())));
revoke all on public.seo_measurements from anon;
grant select,insert,update,delete on public.seo_measurements to authenticated;
