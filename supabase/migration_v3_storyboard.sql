-- IQI Real Estate Automation (PropFlow AI) — Migration v3: Team B Smart Storyboard
-- Run in Supabase -> SQL Editor -> New Query -> Run
-- Idempotent and non-destructive: safe to run multiple times without affecting existing data.

alter table public.properties
  add column if not exists storyboard_plan jsonb default null,
  add column if not exists storyboard_updated_at timestamptz default null;
