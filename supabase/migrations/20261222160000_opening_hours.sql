begin;
alter table public.barbershops add column open_holidays boolean not null default false;
grant update(open_holidays) on public.barbershops to authenticated;
create table public.barber_weekly_hours(
 shop_id uuid not null references public.barbershops(id), weekday smallint not null check(weekday between 0 and 6),
 enabled boolean not null default true, opens_at time not null, closes_at time not null,
 break_start time, break_end time, primary key(shop_id,weekday),
 check(opens_at<closes_at),check((break_start is null and break_end is null) or (break_start is not null and break_end is not null and opens_at<break_start and break_start<break_end and break_end<closes_at)));
create table public.barber_special_days(
 shop_id uuid not null references public.barbershops(id), day date not null,
 enabled boolean not null, opens_at time not null, closes_at time not null, description text not null default '',
 primary key(shop_id,day), check(opens_at<closes_at),check(length(description)<=150));
-- Preserve existing weekly operating hours, including weekends, until configured by the owner.
insert into public.barber_weekly_hours(shop_id,weekday,opens_at,closes_at)
select b.id,d,b.open_time,b.close_time from public.barbershops b cross join generate_series(0,6) d;
create function barber_private.seed_weekly_hours() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.barber_weekly_hours(shop_id,weekday,enabled,opens_at,closes_at)
 select new.id,d,d between 1 and 6,new.open_time,new.close_time from generate_series(0,6) d;
 return new;
end $$;
create trigger seed_weekly_hours after insert on public.barbershops for each row execute function barber_private.seed_weekly_hours();
alter table public.barber_weekly_hours enable row level security;
alter table public.barber_special_days enable row level security;
revoke all on public.barber_weekly_hours,public.barber_special_days from public,anon,authenticated;
grant select on public.barber_weekly_hours,public.barber_special_days to authenticated;
create policy weekly_read on public.barber_weekly_hours for select to authenticated using(public.barber_can(shop_id,null));
create policy special_read on public.barber_special_days for select to authenticated using(public.barber_can(shop_id,null));
create function public.barber_save_hours(p_shop uuid,p_hours jsonb,p_holidays boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 if jsonb_typeof(p_hours)<>'array' or jsonb_array_length(p_hours)<>7 then raise exception 'Invalid weekly schedule';end if;
 if (select count(distinct weekday) from jsonb_to_recordset(p_hours) as x(weekday smallint))<>7 then raise exception 'Invalid weekdays';end if;
 perform 1 from public.barbershops where id=p_shop for update;
 insert into public.barber_weekly_hours(shop_id,weekday,enabled,opens_at,closes_at,break_start,break_end)
 select p_shop,x.weekday,x.enabled,x.opens_at,x.closes_at,x.break_start,x.break_end from jsonb_to_recordset(p_hours) as x(weekday smallint,enabled boolean,opens_at time,closes_at time,break_start time,break_end time)
 on conflict(shop_id,weekday) do update set enabled=excluded.enabled,opens_at=excluded.opens_at,closes_at=excluded.closes_at,break_start=excluded.break_start,break_end=excluded.break_end;
 update public.barbershops set open_holidays=p_holidays where id=p_shop;
end $$;
create function public.barber_save_special_day(p_shop uuid,p_day date,p_enabled boolean,p_opens time,p_closes time,p_description text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 perform 1 from public.barbershops where id=p_shop for update;
 insert into public.barber_special_days values(p_shop,p_day,p_enabled,p_opens,p_closes,p_description)
 on conflict(shop_id,day) do update set enabled=excluded.enabled,opens_at=excluded.opens_at,closes_at=excluded.closes_at,description=excluded.description;
end $$;
create function public.barber_remove_special_day(p_shop uuid,p_day date) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 perform 1 from public.barbershops where id=p_shop for update;
 delete from public.barber_special_days where shop_id=p_shop and day=p_day;
end $$;
-- Gregorian Easter calculation (Meeus/Jones/Butcher), Good Friday is two days earlier.
create function barber_private.national_holiday(p_day date) returns boolean language plpgsql immutable set search_path='' as $$
declare y int:=extract(year from p_day); a int:=y%19; b int:=y/100; c int:=y%100; d int:=b/4; e int:=b%4;
 f int:=(b+8)/25; g int:=(b-f+1)/3; h int:=(19*a+b-d-g+15)%30; i int:=c/4; k int:=c%4;
 l int:=(32+2*e+2*i-h-k)%7; m int:=(a+11*h+22*l)/451; n int:=h+l-7*m+114;
begin
 return to_char(p_day,'MM-DD') in ('01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25')
 or p_day=make_date(y,n/31,n%31+1)-2;
end $$;
create function barber_private.open_ranges(p_shop uuid,p_day date) returns table(opens_at time,closes_at time) language plpgsql stable security definer set search_path='' as $$
declare special public.barber_special_days; weekly public.barber_weekly_hours; holidays boolean;
begin
 select * into special from public.barber_special_days where shop_id=p_shop and day=p_day;
 if found then
  if special.enabled then return query select special.opens_at,special.closes_at;end if;
  return;
 end if;
 select open_holidays into holidays from public.barbershops where id=p_shop;
 if not holidays and barber_private.national_holiday(p_day) then return;end if;
 select * into weekly from public.barber_weekly_hours where shop_id=p_shop and weekday=extract(dow from p_day);
 if not found or not weekly.enabled then return;end if;
 if weekly.break_start is null then return query select weekly.opens_at,weekly.closes_at;
 else return query select weekly.opens_at,weekly.break_start union all select weekly.break_end,weekly.closes_at;end if;
end $$;
create function barber_private.slot_times(p_shop uuid,p_service uuid,p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from public.barber_services s
 join public.barber_staff f on f.shop_id=s.shop_id and f.id=p_staff and f.active
 cross join lateral barber_private.open_ranges(p_shop,p_day) r
 cross join lateral generate_series((p_day+r.opens_at) at time zone 'America/Fortaleza',
 ((p_day+r.closes_at) at time zone 'America/Fortaleza')-make_interval(mins=>s.duration_minutes),interval '15 minutes') slot
 where s.shop_id=p_shop and s.id=p_service and s.active
 and p_day between (now() at time zone 'America/Fortaleza')::date and (now() at time zone 'America/Fortaleza')::date+60
 and slot>now() and not exists(select from public.barber_appointments a where a.shop_id=p_shop and a.staff_id=f.id and a.status in ('scheduled','completed')
 and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(slot,slot+make_interval(mins=>s.duration_minutes),'[)')) order by slot
$$;
create or replace function public.barber_public_slots(p_slug text,p_service uuid,p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from public.barbershops b cross join lateral barber_private.slot_times(b.id,p_service,p_staff,p_day) slot
 where b.id=barber_private.public_shop(p_slug) and b.online_booking_enabled
$$;
create function public.barber_available_days(p_slug text,p_service uuid,p_staff uuid) returns setof date language sql stable security definer set search_path='' as $$
 select day::date from public.barbershops b
 cross join lateral generate_series((now() at time zone 'America/Fortaleza')::date,(now() at time zone 'America/Fortaleza')::date+60,interval '1 day') day
 where b.id=barber_private.public_shop(p_slug) and b.online_booking_enabled and exists(select from barber_private.slot_times(b.id,p_service,p_staff,day::date)) order by day
$$;
create function public.barber_staff_slots(p_shop uuid,p_service uuid,p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from barber_private.slot_times(p_shop,p_service,p_staff,p_day) slot where public.barber_can(p_shop,array['owner','manager','reception'])
$$;
create or replace function public.barber_book(p_shop uuid,p_customer uuid,p_service uuid,p_staff uuid,p_start timestamptz)
returns uuid language plpgsql security invoker set search_path='' as $$
declare s public.barber_services; appointment uuid;
begin
 select * into strict s from public.barber_services where shop_id=p_shop and id=p_service and active;
 insert into public.barber_appointments(shop_id,customer_id,service_id,staff_id,starts_at,ends_at,price_cents)
 values(p_shop,p_customer,p_service,p_staff,p_start,p_start+make_interval(mins=>s.duration_minutes),s.price_cents) returning id into appointment;
 return appointment;
end $$;
create or replace function barber_private.validate_appointment() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.barber_services; booking_day date; start_time time; end_time time;
begin
 if tg_op='UPDATE' then
  if old.status<>'scheduled' or new.status not in ('completed','cancelled','no_show') or
  (new.status='completed' and new.payment_method is null) or (new.status<>'completed' and new.payment_method is not null) then raise exception 'Invalid transition';end if;
  return new;
 end if;
 perform 1 from public.barbershops where id=new.shop_id for share;
 select * into strict s from public.barber_services where shop_id=new.shop_id and id=new.service_id and active;
 if not exists(select from public.barber_staff where shop_id=new.shop_id and id=new.staff_id and active) then raise exception 'Inactive staff';end if;
 new.ends_at:=new.starts_at+make_interval(mins=>s.duration_minutes);
 new.price_cents:=s.price_cents;
 booking_day:=(new.starts_at at time zone 'America/Fortaleza')::date;
 start_time:=(new.starts_at at time zone 'America/Fortaleza')::time;end_time:=(new.ends_at at time zone 'America/Fortaleza')::time;
 if new.starts_at<now() or booking_day<>(new.ends_at at time zone 'America/Fortaleza')::date
 or not exists(select from barber_private.open_ranges(new.shop_id,booking_day) r where start_time>=r.opens_at and end_time<=r.closes_at) then raise exception 'Unavailable time';end if;
 return new;
end $$;
create function public.barber_book_new_customer(p_shop uuid,p_name text,p_phone text,p_email text,p_service uuid,p_staff uuid,p_start timestamptz) returns uuid language plpgsql security invoker set search_path='' as $$
declare cid uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege;end if;
 insert into public.barber_customers(shop_id,name,phone,email) values(p_shop,trim(p_name),p_phone,p_email) returning id into cid;
 return public.barber_book(p_shop,cid,p_service,p_staff,p_start);
end $$;
revoke all on function public.barber_save_hours(uuid,jsonb,boolean),public.barber_save_special_day(uuid,date,boolean,time,time,text),public.barber_remove_special_day(uuid,date),public.barber_staff_slots(uuid,uuid,uuid,date),public.barber_book_new_customer(uuid,text,text,text,uuid,uuid,timestamptz) from public,anon;
grant execute on function public.barber_save_hours(uuid,jsonb,boolean),public.barber_save_special_day(uuid,date,boolean,time,time,text),public.barber_remove_special_day(uuid,date),public.barber_staff_slots(uuid,uuid,uuid,date),public.barber_book_new_customer(uuid,text,text,text,uuid,uuid,timestamptz) to authenticated;
revoke all on function public.barber_available_days(text,uuid,uuid) from public;
grant execute on function public.barber_available_days(text,uuid,uuid) to anon,authenticated;
revoke all on all functions in schema barber_private from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
