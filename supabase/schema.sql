-- Weaverside database. Paste all of this into Supabase → SQL Editor → New query, then press Run.
-- Safe to run again. Everything is prefixed ws_ so it can share a project with other apps.

-- 1. Admins: people allowed to publish, approve and add photos. Put your own email in below.
create table if not exists public.ws_admins (
  email text primary key
);
alter table public.ws_admins enable row level security;  -- nobody can read or change this from the website
insert into public.ws_admins (email) values ('littlelighthousedigital@gmail.com') on conflict do nothing;

create or replace function public.ws_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ws_admins where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
grant execute on function public.ws_is_admin() to anon, authenticated;

-- 2. Documents: events you publish, photos on cards, club edits/additions/hides, and submissions waiting for approval.
-- (Existing projects: 'biz' (local businesses) was added 7 Dec 2026 the same way; see the end of this file.)
-- (Existing projects: the 'clubs' collection was added 2 Dec 2026 by dropping and re-adding ws_docs_collection_check and the read policy.)
create table if not exists public.ws_docs (
  collection text not null check (collection in ('events', 'photos', 'pending', 'clubs', 'biz')),
  id text not null check (id ~ '^[A-Za-z0-9_.:@+~-]{1,200}$'),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);
alter table public.ws_docs enable row level security;

drop policy if exists "ws public read" on public.ws_docs;
create policy "ws public read" on public.ws_docs for select
  using (collection in ('events', 'photos', 'clubs', 'biz') or public.ws_is_admin());

drop policy if exists "ws anyone submits" on public.ws_docs;
create policy "ws anyone submits" on public.ws_docs for insert
  with check (collection = 'pending' or public.ws_is_admin());

drop policy if exists "ws admins change" on public.ws_docs;
create policy "ws admins change" on public.ws_docs for update
  using (public.ws_is_admin()) with check (public.ws_is_admin());

drop policy if exists "ws admins remove" on public.ws_docs;
create policy "ws admins remove" on public.ws_docs for delete
  using (public.ws_is_admin());

grant select, insert, update, delete on public.ws_docs to anon, authenticated;

-- 3. Photos: a public bucket. Anyone can view; only admins can upload or delete. Max 5 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ws-photos', 'ws-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "ws photos admins add" on storage.objects;
create policy "ws photos admins add" on storage.objects for insert to authenticated
  with check (bucket_id = 'ws-photos' and public.ws_is_admin());

drop policy if exists "ws photos admins remove" on storage.objects;
create policy "ws photos admins remove" on storage.objects for delete to authenticated
  using (bucket_id = 'ws-photos' and public.ws_is_admin());

-- 4. Photos sent with a club submission: anyone may add to pending/ (5 MB, images only). Admins move or delete them.
drop policy if exists "ws photos public pending" on storage.objects;
create policy "ws photos public pending" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'ws-photos' and name like 'pending/%');

-- 5. Local businesses directory (7 Dec 2026): allow the 'biz' collection and let the public read it.
alter table public.ws_docs drop constraint if exists ws_docs_collection_check;
alter table public.ws_docs add constraint ws_docs_collection_check check (collection in ('events', 'photos', 'pending', 'clubs', 'biz'));
drop policy if exists "ws public read" on public.ws_docs;
create policy "ws public read" on public.ws_docs for select
  using (collection in ('events', 'photos', 'clubs', 'biz') or public.ws_is_admin());

-- 6. Notice bar (19 Dec 2026): allow the 'notices' collection (admin-written, public read).
alter table public.ws_docs drop constraint if exists ws_docs_collection_check;
alter table public.ws_docs add constraint ws_docs_collection_check check (collection in ('events', 'photos', 'pending', 'clubs', 'biz', 'notices'));
drop policy if exists "ws public read" on public.ws_docs;
create policy "ws public read" on public.ws_docs for select
  using (collection in ('events', 'photos', 'clubs', 'biz', 'notices') or public.ws_is_admin());
