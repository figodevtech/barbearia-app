begin;

create or replace function public.barber_add_schedule_block(p_shop uuid,p_staff uuid,p_start timestamptz,p_end timestamptz,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare starts_local timestamp; ends_local timestamp; all_day boolean;
begin
 if not barber_private.can_record_staff(p_shop,p_staff) then raise insufficient_privilege; end if;
 perform 1 from public.barbershops where id=p_shop for update;
 if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_end<=now() or p_end<=p_start
  or not exists(select from public.barber_staff where shop_id=p_shop and id=p_staff and active) then
  raise exception 'Bloqueio inválido' using errcode='22023';
 end if;

 starts_local:=p_start at time zone 'America/Fortaleza';
 ends_local:=p_end at time zone 'America/Fortaleza';
 all_day:=starts_local::time=time '00:00' and ends_local=starts_local+interval '1 day';
 if not all_day and (p_start<=now() or starts_local::date<>ends_local::date) then
  raise exception 'Bloqueio inválido' using errcode='22023';
 end if;

 if exists (
  select from public.barber_appointments a
  where a.shop_id=p_shop and a.staff_id=p_staff
   and (a.status='scheduled' or (a.status='completed' and a.ends_at>now()))
   and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(p_start,p_end,'[)')
 ) then
  raise exception 'Já existe atendimento nesse período' using errcode='23P01';
 end if;

 insert into public.barber_schedule_blocks(shop_id,staff_id,starts_at,ends_at,reason)
 values(p_shop,p_staff,p_start,p_end,coalesce(trim(p_reason),''));
end $$;

create or replace function public.barber_remove_schedule_block(p_shop uuid,p_block uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.barbershops
  where id=p_shop and public.barber_can(id,array['owner','manager','reception','barber']) for update;
 if not found then raise insufficient_privilege; end if;

 delete from public.barber_schedule_blocks
 where shop_id=p_shop and id=p_block and barber_private.can_record_staff(p_shop,staff_id);
 if not found and not public.barber_can(p_shop,array['owner','manager','reception']) then
  raise insufficient_privilege;
 end if;
end $$;

notify pgrst,'reload schema';
commit;
