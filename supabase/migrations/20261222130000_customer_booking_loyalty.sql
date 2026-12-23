begin;
alter table public.barbershops
 add column online_booking_enabled boolean not null default true,
 add column loyalty_enabled boolean not null default false,
 add column loyalty_goal integer not null default 10 check(loyalty_goal between 2 and 50),
 add column loyalty_reward text not null default 'Um serviço de cortesia' check(length(loyalty_reward) between 2 and 150);
grant update(online_booking_enabled,loyalty_enabled,loyalty_goal,loyalty_reward) on public.barbershops to authenticated;
create table barber_private.customer_accounts(
 shop_id uuid not null, user_id uuid not null references auth.users(id), customer_id uuid not null,
 primary key(shop_id,user_id), unique(shop_id,customer_id),
 foreign key(shop_id,customer_id) references public.barber_customers(shop_id,id));
create table barber_private.loyalty_points(
 appointment_id uuid primary key references public.barber_appointments(id),
 shop_id uuid not null, customer_id uuid not null,
 foreign key(shop_id,customer_id) references public.barber_customers(shop_id,id));
create index on barber_private.loyalty_points(shop_id,customer_id);
create table barber_private.loyalty_redemptions(
 id uuid primary key default gen_random_uuid(), shop_id uuid not null, customer_id uuid not null,
 points integer not null check(points>0), reward text not null, redeemed_at timestamptz not null default now(),
 foreign key(shop_id,customer_id) references public.barber_customers(shop_id,id));
create index on barber_private.loyalty_redemptions(shop_id,customer_id);
create index on public.barber_appointments(shop_id,customer_id,starts_at);
create function barber_private.public_shop(p_slug text) returns uuid language sql stable security definer set search_path='' as $$
 select b.id from public.barbershops b join barber_private.installations i on i.shop_id=b.id
 where b.slug=p_slug and i.claimed_at is not null and i.allowed and i.checked_at>now()-interval '10 minutes'
$$;
create or replace function public.barber_public_menu(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',b.name,'phone',b.phone,'address',b.address,'open_time',b.open_time,'close_time',b.close_time,
 'online_booking_enabled',b.online_booking_enabled,'loyalty_enabled',b.loyalty_enabled,'loyalty_goal',b.loyalty_goal,'loyalty_reward',b.loyalty_reward,
 'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'price_cents',s.price_cents,'duration_minutes',s.duration_minutes) order by s.name) from public.barber_services s where s.shop_id=b.id and s.active),'[]'),
 'staff',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name) from public.barber_staff s where s.shop_id=b.id and s.active),'[]'))
 from public.barbershops b where b.id=barber_private.public_shop(p_slug)
$$;
create function public.barber_register_customer(p_slug text,p_name text,p_phone text) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid:=barber_private.public_shop(p_slug); uid uuid:=auth.uid(); cid uuid; mail text;
begin
 select email into mail from auth.users where id=uid and email_confirmed_at is not null;
 if sid is null or mail is null or length(trim(p_name)) not between 2 and 100 or length(p_phone) not between 8 and 30 then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(sid::text||uid::text,0));
 select customer_id into cid from barber_private.customer_accounts where shop_id=sid and user_id=uid;
 if cid is null then
 insert into public.barber_customers(shop_id,name,phone,email) values(sid,trim(p_name),p_phone,mail) returning id into cid;
 insert into barber_private.customer_accounts values(sid,uid,cid);
 end if;
 return cid;
end $$;
create function public.barber_public_slots(p_slug text,p_service uuid,p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from public.barbershops b
 join public.barber_services s on s.shop_id=b.id and s.id=p_service and s.active
 join public.barber_staff f on f.shop_id=b.id and f.id=p_staff and f.active
 cross join lateral generate_series((p_day+b.open_time) at time zone 'America/Fortaleza',
 ((p_day+b.close_time) at time zone 'America/Fortaleza')-make_interval(mins=>s.duration_minutes),interval '15 minutes') slot
 where b.id=barber_private.public_shop(p_slug) and b.online_booking_enabled
 and p_day between (now() at time zone 'America/Fortaleza')::date and (now() at time zone 'America/Fortaleza')::date+60
 and slot>now() and not exists(select from public.barber_appointments a where a.shop_id=b.id and a.staff_id=f.id and a.status in ('scheduled','completed')
 and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(slot,slot+make_interval(mins=>s.duration_minutes),'[)'))
 order by slot
$$;
create function public.barber_customer_book(p_slug text,p_service uuid,p_staff uuid,p_start timestamptz) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid:=barber_private.public_shop(p_slug); cid uuid;
begin
 select customer_id into cid from barber_private.customer_accounts where shop_id=sid and user_id=auth.uid();
 if cid is null then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
 if not exists(select from public.barber_public_slots(p_slug,p_service,p_staff,(p_start at time zone 'America/Fortaleza')::date) slot where slot=p_start)
 or exists(select from public.barber_appointments a join public.barber_services s on s.id=p_service and s.shop_id=sid where a.shop_id=sid and a.customer_id=cid and a.status='scheduled'
 and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(p_start,p_start+make_interval(mins=>s.duration_minutes),'[)')) then raise exception 'Unavailable time';end if;
 return public.barber_book(sid,cid,p_service,p_staff,p_start);
end $$;
create function public.barber_customer_cancel(p_slug text,p_appointment uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.barber_appointments a set status='cancelled' from barber_private.customer_accounts c
 where a.id=p_appointment and a.shop_id=barber_private.public_shop(p_slug) and c.shop_id=a.shop_id and c.customer_id=a.customer_id and c.user_id=auth.uid() and a.status='scheduled' and a.starts_at>now();
 if not found then raise insufficient_privilege;end if;
end $$;
create function barber_private.points_balance(p_shop uuid,p_customer uuid) returns bigint language sql stable security definer set search_path='' as $$
 select (select count(*) from barber_private.loyalty_points where shop_id=p_shop and customer_id=p_customer) -
 coalesce((select sum(points) from barber_private.loyalty_redemptions where shop_id=p_shop and customer_id=p_customer),0)
$$;
create function barber_private.award_point() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='completed' and old.status='scheduled' and exists(select from public.barbershops where id=new.shop_id and loyalty_enabled) then
 insert into barber_private.loyalty_points values(new.id,new.shop_id,new.customer_id) on conflict do nothing;
 end if;
 return new;
end $$;
create trigger award_loyalty_point after update of status on public.barber_appointments for each row execute function barber_private.award_point();
create function public.barber_customer_dashboard(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',c.name,'points',barber_private.points_balance(c.shop_id,c.id),'appointments',
 coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'starts_at',a.starts_at,'status',a.status,'price_cents',a.price_cents,'service',s.name,'staff',f.name) order by a.starts_at desc)
 from (select * from public.barber_appointments where shop_id=c.shop_id and customer_id=c.id order by starts_at desc limit 100) a
 join public.barber_services s on s.id=a.service_id and s.shop_id=a.shop_id join public.barber_staff f on f.id=a.staff_id and f.shop_id=a.shop_id),'[]'))
 from barber_private.customer_accounts u join public.barber_customers c on c.id=u.customer_id and c.shop_id=u.shop_id
 where u.shop_id=barber_private.public_shop(p_slug) and u.user_id=auth.uid()
$$;
create function public.barber_loyalty_overview(p_shop uuid) returns table(id uuid,name text,points bigint) language sql stable security definer set search_path='' as $$
 select c.id,c.name,barber_private.points_balance(p_shop,c.id) from public.barber_customers c
 where c.shop_id=p_shop and public.barber_can(p_shop,array['owner','manager']) order by c.name
$$;
create function public.barber_redeem_loyalty(p_shop uuid,p_customer uuid) returns void language plpgsql security definer set search_path='' as $$
declare b public.barbershops;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_customer::text,0));
 select * into strict b from public.barbershops where id=p_shop;
 if not b.loyalty_enabled or barber_private.points_balance(p_shop,p_customer)<b.loyalty_goal then raise exception 'Insufficient points';end if;
 insert into barber_private.loyalty_redemptions(shop_id,customer_id,points,reward) values(p_shop,p_customer,b.loyalty_goal,b.loyalty_reward);
end $$;
revoke all on all functions in schema barber_private from public,anon,authenticated;
revoke all on function public.barber_public_slots(text,uuid,uuid,date) from public;
grant execute on function public.barber_public_slots(text,uuid,uuid,date) to anon,authenticated;
revoke all on function public.barber_register_customer(text,text,text),public.barber_customer_book(text,uuid,uuid,timestamptz),public.barber_customer_cancel(text,uuid),public.barber_customer_dashboard(text),public.barber_loyalty_overview(uuid),public.barber_redeem_loyalty(uuid,uuid) from public,anon;
grant execute on function public.barber_register_customer(text,text,text),public.barber_customer_book(text,uuid,uuid,timestamptz),public.barber_customer_cancel(text,uuid),public.barber_customer_dashboard(text),public.barber_loyalty_overview(uuid),public.barber_redeem_loyalty(uuid,uuid) to authenticated;
commit;
