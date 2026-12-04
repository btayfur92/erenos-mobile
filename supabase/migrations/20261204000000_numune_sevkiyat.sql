-- Numune Sevkiyat'ta (Bülent, 4 Aralık 2026): "Numune istendi" denen kayıt Sevkiyat sekmesinde bekleyen numune olarak
-- görünür ve oradan "Numune gönderildi" işaretlenir. Sevkiyat kullanıcısı da işaretleyebilsin diye
-- işaretleme teslim yetkisiyle (can_deliver) yapılır ve gönderim notu aynı adımda yazılır.

create or replace function public.mark_sample_sent(p_record_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_deliver() then
    raise exception 'Bu işlem için yetkiniz yok.';
  end if;
  update records
  set status = 'numune_gonderildi', sample_sent_at = now(), sample_sent_by = auth.uid(),
      sample_sent_note = nullif(trim(coalesce(p_note, '')), '')
  where id = p_record_id and type in ('dogrudan_temin', 'ihale_siparisi') and status = 'numune_istendi';
  if not found then
    raise exception 'Bu kayıtta gönderilmeyi bekleyen numune yok.';
  end if;
end;
$$;

grant execute on function public.mark_sample_sent(uuid, text) to authenticated;
