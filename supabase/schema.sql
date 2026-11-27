-- TruthLens Supabase Database Schema & Row Level Security (RLS)
-- Paste and run this entire script in Supabase Dashboard -> SQL Editor.

-- 1. Analyst Profiles (linked 1:1 with auth.users)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  photo_url text,
  default_confidence_threshold integer not null default 65,
  include_limitations_in_exports boolean not null default true,
  analyst_organization text not null default 'Independent Forensic Unit',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Investigations (main forensic cases)
create table if not exists public.investigations (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_code text not null unique,
  title text not null,
  description text not null default '',
  overall_assessment text not null default 'Inconclusive',
  overall_confidence integer not null default 0,
  summary text not null default '',
  limitations text not null default '',
  recommendations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Evidence Items (images, videos, audio, and text documents)
create table if not exists public.evidence_items (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  investigation_id bigint not null references public.investigations(id) on delete cascade,
  modality text not null check (modality in ('image', 'video', 'audio', 'text')),
  filename text not null,
  mime_type text not null,
  file_size integer not null,
  sha256_hash text not null,
  storage_path text not null,
  ela_path text,
  metadata_json jsonb not null default '{}'::jsonb,
  extracted_text text,
  classification text not null,
  confidence integer not null default 0,
  technical_summary text not null,
  created_at timestamptz not null default now()
);

-- 4. Forensic Findings (region, timestamp, or text-excerpt detections)
create table if not exists public.forensic_findings (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  evidence_item_id bigint not null references public.evidence_items(id) on delete cascade,
  what_detected text not null,
  where_detected text not null,
  why_flagged text not null,
  analysis_method text not null,
  confidence integer not null default 0,
  limitations text not null,
  classification text not null,
  region_json jsonb,
  created_at timestamptz not null default now()
);

-- 5. Cross-Modal Correlations (audio/video sync, transcript consistency, etc.)
create table if not exists public.cross_modal_correlations (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  investigation_id bigint not null references public.investigations(id) on delete cascade,
  pair_type text not null,
  title text not null,
  source_evidence_ids jsonb not null default '[]'::jsonb,
  finding_summary text not null,
  consistency_status text not null,
  confidence integer not null default 0,
  limitations text not null,
  created_at timestamptz not null default now()
);

-- 6. Activity Logs (audit trail for recent workspace activity)
create table if not exists public.activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  investigation_id bigint references public.investigations(id) on delete set null,
  action_type text not null,
  description text not null,
  created_at timestamptz not null default now()
);

-- Helpful Indexes
create index if not exists idx_investigations_user_created
  on public.investigations (user_id, created_at desc);

create index if not exists idx_evidence_items_investigation
  on public.evidence_items (investigation_id, created_at desc);

create index if not exists idx_forensic_findings_evidence
  on public.forensic_findings (evidence_item_id);

create index if not exists idx_cross_modal_investigation
  on public.cross_modal_correlations (investigation_id);

create index if not exists idx_activity_logs_user_created
  on public.activity_logs (user_id, created_at desc);

-- Auto-update updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_investigations_updated_at on public.investigations;
create trigger trg_investigations_updated_at
  before update on public.investigations
  for each row execute function public.set_updated_at();

-- Enable Row Level Security (RLS) on every table
alter table public.profiles enable row level security;
alter table public.investigations enable row level security;
alter table public.evidence_items enable row level security;
alter table public.forensic_findings enable row level security;
alter table public.cross_modal_correlations enable row level security;
alter table public.activity_logs enable row level security;

-- RLS Policies: Rows belong strictly to the authenticated user (auth.uid() = user_id)
drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile"
  on public.profiles
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own investigations" on public.investigations;
create policy "Users manage own investigations"
  on public.investigations
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own evidence items" on public.evidence_items;
create policy "Users manage own evidence items"
  on public.evidence_items
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own forensic findings" on public.forensic_findings;
create policy "Users manage own forensic findings"
  on public.forensic_findings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own cross-modal correlations" on public.cross_modal_correlations;
create policy "Users manage own cross-modal correlations"
  on public.cross_modal_correlations
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own activity logs" on public.activity_logs;
create policy "Users manage own activity logs"
  on public.activity_logs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
