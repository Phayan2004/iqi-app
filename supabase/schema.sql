-- รันสคริปต์นี้ใน Supabase -> SQL Editor -> New Query -> Run

create table if not exists public.properties (
  id uuid default gen_random_uuid() primary key,
  property_code text unique not null,
  status text not null default '01_New_Lead',
  project_name text not null,
  property_type text default 'คอนโด',
  zone text,
  price_thb numeric default 0,
  specs_summary text,
  owner_name text,
  owner_phone text,
  source_url text,
  ddproperty_check_status text default 'ไม่พบบน DDproperty (รออนุมัติ)',
  ai_score integer default 0,
  ai_score_reason text,
  updated_at timestamptz default now(),
  created_at timestamptz default now()
);

create table if not exists public.push_subscriptions (
  id uuid default gen_random_uuid() primary key,
  role text not null check (role in ('team_a', 'team_b', 'team_c')),
  device_label text,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz default now()
);

-- เปิด Row Level Security (API บน Server ใช้ Service Role Key เข้าถึงได้เต็มสิทธิ์)
alter table public.properties enable row level security;
alter table public.push_subscriptions enable row level security;

-- อนุญาตให้หน้าแอปอ่านรายการทรัพย์ได้
create policy "Allow public read properties"
  on public.properties for select
  using (true);
