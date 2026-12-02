-- Bildirim kutusu (Bülent, 2 Aralık 2026): telefonlara giden her bildirim, alan kişi için burada da saklanır.
-- Ana sayfada Raporlar ve Anımsatıcılar'ın yanındaki zil ikonundan görülür.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null default '',
  url text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;

-- Herkes yalnızca kendi bildirimlerini görür, okundu işaretler ve silebilir. Kayıtları sunucu yazar.
drop policy if exists "notifications_read" on public.notifications;
create policy "notifications_read" on public.notifications for select to authenticated
  using (user_id = auth.uid() and public.is_active_user());
drop policy if exists "notifications_update" on public.notifications;
create policy "notifications_update" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "notifications_delete" on public.notifications;
create policy "notifications_delete" on public.notifications for delete to authenticated
  using (user_id = auth.uid());
