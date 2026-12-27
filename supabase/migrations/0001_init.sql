create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  slug text not null unique,
  owner_id uuid not null references public.profiles(id),
  invite_code text not null unique,
  storage_quota bigint not null check (storage_quota > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.tenant_members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);
create index on public.tenant_members (user_id);
create table public.files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id),
  original_name text not null,
  mime_type text not null,
  file_size bigint not null,
  storage_path text not null,
  current_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, tenant_id)
);
create unique index files_live_name on public.files (tenant_id, lower(original_name)) where deleted_at is null;
create index files_tenant_created on public.files (tenant_id, created_at desc) where deleted_at is null;
create table public.file_versions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null,
  tenant_id uuid not null,
  version_number int not null,
  storage_path text not null unique,
  file_size bigint not null check (file_size > 0),
  mime_type text not null,
  sha256 text not null,
  uploaded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (file_id, version_number),
  foreign key (file_id, tenant_id) references public.files(id, tenant_id) on delete cascade
);
create index on public.file_versions (tenant_id);
create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null,
  tenant_id uuid not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (file_id, tenant_id) references public.files(id, tenant_id) on delete cascade
);
create index on public.share_links (tenant_id, created_at desc);
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid references public.profiles(id),
  action text not null,
  file_id uuid references public.files(id) on delete set null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.activity_logs (tenant_id, created_at desc);
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  invited_by uuid not null references public.profiles(id),
  invite_token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
-- Objects that must be removed from storage (retried until it succeeds).
create table public.storage_cleanup (
  storage_path text primary key,
  not_before timestamptz not null default now()
);

-- Row Level Security: signed-in users may only READ rows of their own tenants
-- through the Supabase Data API. All writes go through the backend.
create or replace function public.is_member(t uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from tenant_members where tenant_id = t and user_id = auth.uid()) $$;

alter table public.profiles enable row level security;
alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.files enable row level security;
alter table public.file_versions enable row level security;
alter table public.share_links enable row level security;
alter table public.activity_logs enable row level security;
alter table public.invitations enable row level security;
alter table public.storage_cleanup enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.tenant_members, public.files, public.activity_logs to authenticated;
grant select (id, name, slug, owner_id, storage_quota, created_at) on public.tenants to authenticated;
grant select (id, file_id, tenant_id, version_number, file_size, uploaded_by, created_at) on public.file_versions to authenticated;
grant select (id, file_id, tenant_id, expires_at, created_by, created_at, revoked_at) on public.share_links to authenticated;

create policy own_profile on public.profiles for select to authenticated using (id = auth.uid());
create policy member_read on public.tenants for select to authenticated using (public.is_member(id));
create policy member_read on public.tenant_members for select to authenticated using (public.is_member(tenant_id));
create policy member_read on public.files for select to authenticated using (public.is_member(tenant_id) and deleted_at is null);
create policy member_read on public.file_versions for select to authenticated using (public.is_member(tenant_id));
create policy member_read on public.share_links for select to authenticated using (public.is_member(tenant_id));
create policy member_read on public.activity_logs for select to authenticated using (public.is_member(tenant_id));

-- Private bucket. No storage.objects policies, so only the backend (service role) can access it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('campusdrive-files', 'campusdrive-files', false, 15728640)
on conflict (id) do update set public = false;
