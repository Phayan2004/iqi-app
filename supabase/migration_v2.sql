-- IQI Real Estate Automation (PropFlow AI) — Non-Destructive Migration v2
-- Run in Supabase -> SQL Editor -> New Query -> Run
-- Safe to run multiple times (idempotent); preserves all existing rows.

-- 1. Add media, raw post, and Google Drive / Shotstack columns to public.properties
alter table public.properties
  add column if not exists image_urls jsonb default '[]'::jsonb,
  add column if not exists raw_post_text text,
  add column if not exists drive_root_id text,
  add column if not exists drive_raw_id text,
  add column if not exists drive_final_id text,
  add column if not exists drive_folder_url text,
  add column if not exists final_video_url text;

-- 2. Helpful indexes for deduplication and tab filtering
create index if not exists idx_properties_status on public.properties (status);
create index if not exists idx_properties_source_url on public.properties (source_url);

-- 3. Migrate push_subscriptions unique constraint from (endpoint) to (endpoint, role)
--    so a single device can subscribe to notifications for all 3 teams (team_a, team_b, team_c).
do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'push_subscriptions_endpoint_key'
      and conrelid = 'public.push_subscriptions'::regclass
  ) then
    alter table public.push_subscriptions
      drop constraint push_subscriptions_endpoint_key;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'push_subscriptions_endpoint_role_key'
      and conrelid = 'public.push_subscriptions'::regclass
  ) then
    alter table public.push_subscriptions
      add constraint push_subscriptions_endpoint_role_key unique (endpoint, role);
  end if;
end $$;
