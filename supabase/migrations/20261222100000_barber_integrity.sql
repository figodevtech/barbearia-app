begin;
set local search_path=public,extensions;
-- Prevent direct API callers from changing identity, service price or duration.
revoke insert,update on public.barber_appointments from authenticated;
grant insert(shop_id,customer_id,service_id,staff_id,starts_at,ends_at,price_cents) on public.barber_appointments to authenticated;
grant update(status,payment_method) on public.barber_appointments to authenticated;
create function barber_private.validate_appointment() returns trigger language plpgsql security invoker set search_path='' as $$
declare s public.barber_services; b public.barbershops;
begin
 if tg_op='UPDATE' then
 if old.status<>'scheduled' or new.status not in ('completed','cancelled','no_show') or
 (new.status='completed' and new.payment_method is null) or (new.status<>'completed' and new.payment_method is not null) then raise exception 'Invalid transition';end if;
 return new;
 end if;
 select * into strict s from public.barber_services where shop_id=new.shop_id and id=new.service_id and active;
 select * into strict b from public.barbershops where id=new.shop_id;
 if not exists(select from public.barber_staff where shop_id=new.shop_id and id=new.staff_id and active) then raise exception 'Inactive staff';end if;
 new.ends_at:=new.starts_at+make_interval(mins=>s.duration_minutes);
 new.price_cents:=s.price_cents;
 if new.starts_at<now() or (new.starts_at at time zone 'America/Fortaleza')::time<b.open_time or
 (new.ends_at at time zone 'America/Fortaleza')::time>b.close_time or (new.starts_at at time zone 'America/Fortaleza')::date<>(new.ends_at at time zone 'America/Fortaleza')::date then raise exception 'Invalid time';end if;
 return new;
end $$;
create trigger validate_appointment before insert or update on public.barber_appointments for each row execute function barber_private.validate_appointment();
create function public.barber_public_shop_id(p_slug text) returns uuid language sql stable security definer set search_path='' as $$
 select id from public.barbershops where slug=p_slug
$$;
revoke all on function public.barber_public_shop_id(text) from public,anon,authenticated;
grant execute on function public.barber_public_shop_id(text) to service_role;
create function public.barber_grant_member(p_shop uuid,p_email text,p_role text) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
 if not public.barber_can(p_shop,array['owner']) or p_role not in ('manager','barber','reception') then raise insufficient_privilege;end if;
 select id into strict uid from auth.users where lower(email)=lower(trim(p_email)) and email_confirmed_at is not null;
 if uid=auth.uid() or exists(select from public.barber_members where shop_id=p_shop and user_id=uid and role='owner') then raise insufficient_privilege;end if;
 insert into public.barber_members values(p_shop,uid,p_role,true)
 on conflict(shop_id,user_id) do update set role=excluded.role,active=true;
end $$;
create function public.barber_list_members(p_shop uuid) returns table(id uuid,email text,role text,active boolean)
language sql stable security definer set search_path='' as $$
 select m.user_id,u.email::text,m.role,m.active from public.barber_members m join auth.users u on u.id=m.user_id
 where m.shop_id=p_shop and public.barber_can(p_shop,array['owner'])
$$;
create function public.barber_revoke_member(p_shop uuid,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner']) then raise insufficient_privilege;end if;
 update public.barber_members set active=false where shop_id=p_shop and user_id=p_user and role<>'owner';
end $$;
revoke all on function public.barber_grant_member(uuid,text,text),public.barber_list_members(uuid),public.barber_revoke_member(uuid,uuid) from public,anon;
grant execute on function public.barber_grant_member(uuid,text,text),public.barber_list_members(uuid),public.barber_revoke_member(uuid,uuid) to authenticated;
commit;
