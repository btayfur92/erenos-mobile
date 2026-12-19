-- Kart birleştirme (Bülent, 19 Aralık 2026): aynı hastane/müşteri veya ürün farklı adlarla açılmışsa
-- Ayarlar'dan tek karta indirilir. Seçilen kart kalır; diğer kartlara bağlı kayıtlar, görüşmeler,
-- kalemler ve numuneler kalan karta taşınır, diğer kartlar silinir. Yalnızca admin ve yönetici yapabilir.

create or replace function public.merge_cards(p_kind text, p_keep uuid, p_merge uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_keep text;
  v_ids uuid[];
  v_names text[];
  v_moved int := 0;
  v_n int;
begin
  if not public.is_manager() then
    raise exception 'Kartları yalnızca admin ve yönetici birleştirebilir.';
  end if;
  v_ids := array(select distinct x from unnest(p_merge) x where x is not null and x <> p_keep);
  if coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'Birleştirmek için en az iki kart seçin.';
  end if;

  if p_kind = 'customer' then
    select name into v_keep from customers where id = p_keep for update;
    if v_keep is null then raise exception 'Kalacak kart bulunamadı.'; end if;
    select array_agg(name) into v_names from customers where id = any (v_ids);
    if coalesce(array_length(v_names, 1), 0) <> array_length(v_ids, 1) then
      raise exception 'Seçilen kartlardan biri bulunamadı. Sayfayı yenileyip tekrar deneyin.';
    end if;

    update records set customer_id = p_keep, hospital = v_keep where customer_id = any (v_ids);
    get diagnostics v_n = row_count; v_moved := v_moved + v_n;
    update meetings set customer_id = p_keep, hospital = v_keep where customer_id = any (v_ids);
    get diagnostics v_n = row_count; v_moved := v_moved + v_n;

    -- Kalan kartta boş olan il, ilçe, ilgili kişi ve telefon diğer kartlardan doldurulur.
    update customers k set
      city = coalesce(nullif(trim(k.city), ''), m.city),
      district = coalesce(nullif(trim(k.district), ''), m.district),
      contact_name = coalesce(nullif(trim(k.contact_name), ''), m.contact_name),
      contact_phone = coalesce(nullif(trim(k.contact_phone), ''), m.contact_phone)
    from (
      select
        (array_agg(city) filter (where nullif(trim(city), '') is not null))[1] city,
        (array_agg(district) filter (where nullif(trim(district), '') is not null))[1] district,
        (array_agg(contact_name) filter (where nullif(trim(contact_name), '') is not null))[1] contact_name,
        (array_agg(contact_phone) filter (where nullif(trim(contact_phone), '') is not null))[1] contact_phone
      from customers where id = any (v_ids)
    ) m
    where k.id = p_keep;

    delete from customers where id = any (v_ids);

  elsif p_kind = 'product' then
    select name into v_keep from products where id = p_keep for update;
    if v_keep is null then raise exception 'Kalacak kart bulunamadı.'; end if;
    select array_agg(name) into v_names from products where id = any (v_ids);
    if coalesce(array_length(v_names, 1), 0) <> array_length(v_ids, 1) then
      raise exception 'Seçilen kartlardan biri bulunamadı. Sayfayı yenileyip tekrar deneyin.';
    end if;

    update record_lines set product_id = p_keep, product_name = v_keep where product_id = any (v_ids);
    get diagnostics v_n = row_count; v_moved := v_moved + v_n;
    -- Numune kalemleri ürün adını ayrıca saklar.
    update sample_items set product_name = v_keep
      where lower(trim(product_name)) in (select lower(trim(n)) from unnest(v_names) n);

    delete from products where id = any (v_ids);

  else
    raise exception 'Bilinmeyen kart türü: %', p_kind;
  end if;

  return v_moved;
end;
$$;

revoke all on function public.merge_cards(text, uuid, uuid[]) from public, anon;
grant execute on function public.merge_cards(text, uuid, uuid[]) to authenticated;
