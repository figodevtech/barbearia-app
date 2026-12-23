begin;
alter table public.barber_appointments add column recorded_manually boolean not null default false;
create table barber_private.staff_member_links(
 shop_id uuid not null,user_id uuid not null,staff_id uuid not null,
 primary key(shop_id,user_id),unique(shop_id,staff_id),
 foreign key(shop_id,user_id) references public.barber_members(shop_id,user_id),
 foreign key(shop_id,staff_id) references public.barber_staff(shop_id,id));
create function public.barber_link_staff_member(p_shop uuid,p_user uuid,p_staff uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner']) then raise insufficient_privilege;end if;
 if not exists(select from public.barber_members where shop_id=p_shop and user_id=p_user and role='barber' and active) then raise insufficient_privilege;end if;
 if p_staff is null then delete from barber_private.staff_member_links where shop_id=p_shop and user_id=p_user;
 else insert into barber_private.staff_member_links values(p_shop,p_user,p_staff) on conflict(shop_id,user_id) do update set staff_id=excluded.staff_id;end if;
end $$;
create function public.barber_list_staff_links(p_shop uuid) returns table(user_id uuid,staff_id uuid) language sql stable security definer set search_path='' as $$
 select l.user_id,l.staff_id from barber_private.staff_member_links l where l.shop_id=p_shop and public.barber_can(p_shop,array['owner'])
$$;
create function public.barber_my_staff(p_shop uuid) returns uuid language sql stable security definer set search_path='' as $$
 select l.staff_id from barber_private.staff_member_links l where l.shop_id=p_shop and l.user_id=auth.uid() and public.barber_can(p_shop,array['barber'])
$$;
create or replace function public.barber_revoke_member(p_shop uuid,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner']) then raise insufficient_privilege;end if;
 update public.barber_members set active=false where shop_id=p_shop and user_id=p_user and role<>'owner';
 delete from barber_private.staff_member_links where shop_id=p_shop and user_id=p_user;
end $$;
create or replace function public.barber_grant_member(p_shop uuid,p_email text,p_role text) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
 if not public.barber_can(p_shop,array['owner']) or p_role not in ('manager','barber','reception') then raise insufficient_privilege;end if;
 select id into strict uid from auth.users where lower(email)=lower(trim(p_email)) and email_confirmed_at is not null;
 if uid=auth.uid() or exists(select from public.barber_members where shop_id=p_shop and user_id=uid and role='owner') then raise insufficient_privilege;end if;
 insert into public.barber_members values(p_shop,uid,p_role,true) on conflict(shop_id,user_id) do update set role=excluded.role,active=true;
 if p_role<>'barber' then delete from barber_private.staff_member_links where shop_id=p_shop and user_id=uid;end if;
end $$;
create function barber_private.can_record_staff(p_shop uuid,p_staff uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.barber_can(p_shop,array['owner','manager','reception']) or coalesce(public.barber_my_staff(p_shop)=p_staff,false)
$$;
create or replace function barber_private.validate_appointment() returns trigger language plpgsql security definer set search_path='' as $$
declare q record; booking_day date; start_time time; end_time time;
begin
 if tg_op='UPDATE' then
  if old.status<>'scheduled' or new.status not in ('completed','cancelled','no_show') or (new.status='completed' and new.payment_method is null) or (new.status<>'completed' and new.payment_method is not null) then raise exception 'Invalid transition';end if;
  if new.status in ('completed','no_show') and new.starts_at>now() then raise exception 'Appointment has not started';end if;
  return new;
 end if;
 perform 1 from public.barbershops where id=new.shop_id for share;
 new.service_ids:=coalesce(new.service_ids,array[new.service_id]);
 if new.service_ids[1] is distinct from new.service_id then raise exception 'Invalid primary service';end if;
 select * into strict q from barber_private.service_quote(new.shop_id,new.service_ids);
 if not exists(select from public.barber_staff where shop_id=new.shop_id and id=new.staff_id and active) then raise exception 'Inactive staff';end if;
 new.ends_at:=new.starts_at+make_interval(mins=>q.duration);new.price_cents:=q.price;new.service_lines:=q.lines;
 if new.recorded_manually then
  if new.ends_at>now() then raise exception 'Attendance has not ended';end if;
  return new;
 end if;
 booking_day:=(new.starts_at at time zone 'America/Fortaleza')::date;
 start_time:=(new.starts_at at time zone 'America/Fortaleza')::time;end_time:=(new.ends_at at time zone 'America/Fortaleza')::time;
 if new.starts_at<now() or booking_day<>(new.ends_at at time zone 'America/Fortaleza')::date or not exists(select from barber_private.staff_ranges(new.shop_id,new.staff_id,booking_day) r where start_time>=r.opens_at and end_time<=r.closes_at) then raise exception 'Unavailable time';end if;
 return new;
end $$;
create or replace function barber_private.set_completed_at() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='scheduled' and new.status='completed' then
  new.completed_at:=case when new.recorded_manually then new.ends_at else now() end;
 end if;
 return new;
end $$;
create or replace function barber_private.consume_package() returns trigger language plpgsql security definer set search_path='' as $$
declare svc uuid; sale public.barber_package_sales; portion int; used_at timestamptz;
begin
 if new.status='completed' and old.status='scheduled' and new.payment_method='PACKAGE' then
  used_at:=case when new.recorded_manually then new.ends_at else now() end;
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,0));
  foreach svc in array new.service_ids loop
   select * into sale from public.barber_package_sales where shop_id=new.shop_id and customer_id=new.customer_id and svc=any(service_ids) and purchased_at<=used_at and expires_at>used_at and used<credits order by expires_at,id limit 1 for update;
   if not found then raise exception 'No eligible package credit for all services';end if;
   portion:=sale.price_cents/sale.credits+case when sale.used<sale.price_cents%sale.credits then 1 else 0 end;
   update public.barber_package_sales set used=used+1 where id=sale.id and shop_id=new.shop_id;
   insert into barber_private.package_usage values(new.id,svc,new.shop_id,sale.id,portion);
   if new.package_sale_id is null then new.package_sale_id:=sale.id;end if;
  end loop;
 end if;
 return new;
end $$;
create or replace function barber_private.record_commission() returns trigger language plpgsql security definer set search_path='' as $$
declare rate numeric;base int;
begin
 if new.status='completed' and old.status='scheduled' then
  select commission_percent into strict rate from public.barber_staff where shop_id=new.shop_id and id=new.staff_id;
  if new.payment_method='PACKAGE' then select coalesce(sum(allocated_cents),0)::int into base from barber_private.package_usage where appointment_id=new.id and shop_id=new.shop_id;
  else base:=new.price_cents;end if;
  insert into barber_private.staff_commissions(appointment_id,shop_id,staff_id,commission_percent,base_cents,commission_cents,earned_at)
  values(new.id,new.shop_id,new.staff_id,rate,base,round(base*rate/100)::int,new.completed_at);
 end if;
 return new;
end $$;
create function public.barber_record_completed(p_shop uuid,p_customer uuid,p_name text,p_phone text,p_email text,p_services uuid[],p_staff uuid,p_start timestamptz,p_payment text) returns uuid language plpgsql security definer set search_path='' as $$
declare cid uuid:=p_customer;appointment uuid;
begin
 if not barber_private.can_record_staff(p_shop,p_staff) or p_payment not in ('PIX','CASH','CREDIT','DEBIT','OTHER','PACKAGE') then raise insufficient_privilege;end if;
 if p_start is null or p_start>now() then raise exception 'Invalid attendance time';end if;
 if cid is null then
  if p_name is null or length(trim(p_name)) not between 2 and 100 or length(coalesce(p_phone,''))>30 or length(coalesce(p_email,''))>254 then raise exception 'Invalid customer';end if;
  insert into public.barber_customers(shop_id,name,phone,email) values(p_shop,trim(p_name),p_phone,p_email) returning id into cid;
 end if;
 insert into public.barber_appointments(shop_id,customer_id,service_id,service_ids,staff_id,starts_at,ends_at,price_cents,recorded_manually)
 values(p_shop,cid,p_services[1],p_services,p_staff,p_start,p_start+interval '1 minute',0,true) returning id into appointment;
 update public.barber_appointments set status='completed',payment_method=p_payment where id=appointment and shop_id=p_shop;
 return appointment;
end $$;
create function public.barber_set_appointment_status(p_shop uuid,p_appointment uuid,p_status text,p_payment text) returns void language plpgsql security definer set search_path='' as $$
declare a public.barber_appointments;
begin
 select * into a from public.barber_appointments where shop_id=p_shop and id=p_appointment and status='scheduled' for update;
 if not found or not barber_private.can_record_staff(p_shop,a.staff_id) then raise insufficient_privilege;end if;
 update public.barber_appointments set status=p_status,payment_method=case when p_status='completed' then p_payment else null end where shop_id=p_shop and id=p_appointment;
end $$;
revoke all on function public.barber_link_staff_member(uuid,uuid,uuid),public.barber_list_staff_links(uuid),public.barber_my_staff(uuid),public.barber_record_completed(uuid,uuid,text,text,text,uuid[],uuid,timestamptz,text),public.barber_set_appointment_status(uuid,uuid,text,text) from public,anon;
grant execute on function public.barber_link_staff_member(uuid,uuid,uuid),public.barber_list_staff_links(uuid),public.barber_my_staff(uuid),public.barber_record_completed(uuid,uuid,text,text,text,uuid[],uuid,timestamptz,text),public.barber_set_appointment_status(uuid,uuid,text,text) to authenticated;
revoke all on function barber_private.can_record_staff(uuid,uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
