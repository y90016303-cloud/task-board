-- Run this in Supabase SQL Editor. RLS keeps every row private to its owner.
create table if not exists public.workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  onboarding_complete boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  completed boolean not null default false,
  due_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.workspaces enable row level security;
alter table public.tasks enable row level security;
create policy "Users manage only their workspace" on public.workspaces for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage only their tasks" on public.tasks for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public) values ('nebula-private', 'nebula-private', false) on conflict (id) do nothing;
create policy "Users manage only their files" on storage.objects for all using (bucket_id = 'nebula-private' and auth.uid()::text = (storage.foldername(name))[1]) with check (bucket_id = 'nebula-private' and auth.uid()::text = (storage.foldername(name))[1]);
