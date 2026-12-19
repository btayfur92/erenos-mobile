-- Aralıklı bildirim (Bülent, 19 Aralık 2026): telefon bildirimleri (web push) kişi başına dakikada en fazla 1 gider.
-- Bildirimler önce notifications tablosuna (kuyruk) yazılır ve bildirim kutusunda hemen görünür; telefona
-- her kişi için sırayla, dakikada bir gönderilir. Hiçbir bildirim kaybolmaz.

-- pushed:     telefona gönderildi mi (eski kayıtlar gönderilmiş sayılır)
-- push_after: ne zamandan itibaren gönderilebilir
-- pushed_at:  gönderildiği an (kişi başına dakikada 1 kuralı buna bakar)
-- tag:        bildirim türü (ör. arama-hatirlatma, animsatici-<id>)
-- seq:        sıra numarası (aynı anda eklenenler eklendiği sırayla gider)
-- hidden:     tekrarlayan hatırlatmalar listede kalabalık yapmasın diye gizlenir (telefona yine gider)
-- Varsayılan true: uygulama kuyruğa yazarken pushed = false verir. Böylece eski sürümün (doğrudan gönderip) yazdığı
-- kayıtlar kuyruğa girmez ve hiçbir bildirim iki kez gitmez; SQL ile kod hangi sırayla canlıya alınırsa alınsın.
alter table public.notifications add column if not exists pushed boolean not null default true;
alter table public.notifications add column if not exists push_after timestamptz not null default now();
alter table public.notifications add column if not exists pushed_at timestamptz;
alter table public.notifications add column if not exists tag text;
alter table public.notifications add column if not exists hidden boolean not null default false;
-- Aynı anda eklenen bildirimlerin sırası korunsun diye artan sıra numarası.
alter table public.notifications add column if not exists seq bigint generated always as identity;

create index if not exists notifications_queue_idx on public.notifications (user_id, push_after, seq) where not pushed;
create index if not exists notifications_pushed_idx on public.notifications (user_id, pushed_at) where pushed_at is not null;

-- Kuyruktan gönderilecekleri seçer: her kişi için yalnızca en eski 1 bildirim, o kişiye son 55 saniyede
-- gönderim yapılmadıysa. Seçilenler gönderildi işaretlenip döndürülür; uygulama bunları telefona yollar.
-- Kilit (pg_advisory_xact_lock) sayesinde iki çağrı aynı anda çalışsa bile aynı bildirim iki kez gönderilmez.
create or replace function public.claim_push_queue()
returns table (id uuid, user_id uuid, title text, body text, url text, tag text)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('erenos_push_queue'));
  return query
  with picked as (
    select distinct on (n.user_id) n.id
    from public.notifications n
    where not n.pushed
      and n.push_after <= now()
      and not exists (
        select 1 from public.notifications p
        where p.user_id = n.user_id and p.pushed_at > clock_timestamp() - interval '55 seconds'
      )
    order by n.user_id, n.push_after, n.seq
  )
  update public.notifications n
     set pushed = true, pushed_at = clock_timestamp()
    from picked
   where n.id = picked.id
  returning n.id, n.user_id, n.title, n.body, n.url, n.tag;
end;
$$;

-- Yalnızca sunucu (service role) çağırabilir.
revoke all on function public.claim_push_queue() from public, anon, authenticated;
grant execute on function public.claim_push_queue() to service_role;
