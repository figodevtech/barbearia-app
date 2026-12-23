begin;
alter table public.barber_appointments add column service_ids uuid[],add column service_lines jsonb;
-- Earlier appointments already have their historical price and duration.
alter table public.barber_appointments disable trigger validate_appointment;
update public.barber_appointments a set service_ids=array[a.service_id],service_lines=jsonb_build_array(jsonb_build_object('id',a.service_id,'name',s.name,'price_cents',a.price_cents,'duration_minutes',extract(epoch from a.ends_at-a.starts_at)::int/60))
from public.barber_services s where s.shop_id=a.shop_id and s.id=a.service_id;
alter table public.barber_appointments enable trigger validate_appointment;
alter table public.barber_appointments alter column service_ids set not null,alter column service_lines set not null;
grant insert(service_ids) on public.barber_appointments to authenticated;
create table public.barber_staff_hours(
 shop_id uuid not null,staff_id uuid not null,weekday smallint not null check(weekday between 0 and 6),
 enabled boolean not null,opens_at time not null,closes_at time not null,break_start time,break_end time,
 primary key(shop_id,staff_id,weekday),foreign key(shop_id,staff_id) references public.barber_staff(shop_id,id),
 check(opens_at<closes_at),check((break_start is null and break_end is null) or (break_start is not null and break_end is not null and opens_at<break_start and break_start<break_end and break_end<closes_at)));
alter table public.barber_staff_hours enable row level security;
revoke all on public.barber_staff_hours from public,anon,authenticated;
grant select on public.barber_staff_hours to authenticated;
create policy staff_hours_read on public.barber_staff_hours for select to authenticated using(public.barber_can(shop_id,null));
create function public.barber_save_staff_hours(p_shop uuid,p_staff uuid,p_hours jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 if jsonb_typeof(p_hours)<>'array' or jsonb_array_length(p_hours)>7 or not exists(select from public.barber_staff where shop_id=p_shop and id=p_staff) then raise exception 'Invalid schedule';end if;
 if (select count(distinct weekday) from jsonb_to_recordset(p_hours) as x(weekday smallint))<>jsonb_array_length(p_hours) then raise exception 'Invalid weekdays';end if;
 perform 1 from public.barbershops where id=p_shop for update;
 delete from public.barber_staff_hours where shop_id=p_shop and staff_id=p_staff;
 insert into public.barber_staff_hours(shop_id,staff_id,weekday,enabled,opens_at,closes_at,break_start,break_end)
 select p_shop,p_staff,x.weekday,x.enabled,x.opens_at,x.closes_at,x.break_start,x.break_end from jsonb_to_recordset(p_hours) as x(weekday smallint,enabled boolean,opens_at time,closes_at time,break_start time,break_end time);
end $$;
create function barber_private.staff_ranges(p_shop uuid,p_staff uuid,p_day date) returns table(opens_at time,closes_at time) language plpgsql stable security definer set search_path='' as $$
declare h public.barber_staff_hours;
begin
 select * into h from public.barber_staff_hours where shop_id=p_shop and staff_id=p_staff and weekday=extract(dow from p_day);
 if not found then return query select r.opens_at,r.closes_at from barber_private.open_ranges(p_shop,p_day) r;return;end if;
 if not h.enabled then return;end if;
 return query select greatest(r.opens_at,w.start_at),least(r.closes_at,w.end_at)
 from barber_private.open_ranges(p_shop,p_day) r
 cross join lateral (select h.opens_at as start_at,coalesce(h.break_start,h.closes_at) as end_at union all select h.break_end,h.closes_at where h.break_end is not null) w
 where greatest(r.opens_at,w.start_at)<least(r.closes_at,w.end_at);
end $$;
create function barber_private.service_quote(p_shop uuid,p_services uuid[]) returns table(duration int,price int,lines jsonb) language sql stable security definer set search_path='' as $$
 select sum(s.duration_minutes)::int,sum(s.price_cents)::int,jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'duration_minutes',s.duration_minutes,'price_cents',s.price_cents) order by x.position)
 from unnest(p_services) with ordinality x(id,position) join public.barber_services s on s.shop_id=p_shop and s.id=x.id and s.active
 having cardinality(p_services)>0 and count(*)=cardinality(p_services) and count(distinct s.id)=cardinality(p_services)
$$;
create function barber_private.multi_slots(p_shop uuid,p_services uuid[],p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from barber_private.service_quote(p_shop,p_services) q
 join public.barber_staff f on f.shop_id=p_shop and f.id=p_staff and f.active
 cross join lateral barber_private.staff_ranges(p_shop,p_staff,p_day) r
 cross join lateral generate_series((p_day+r.opens_at) at time zone 'America/Fortaleza',((p_day+r.closes_at) at time zone 'America/Fortaleza')-make_interval(mins=>q.duration),interval '15 minutes') slot
 where p_day>=(now() at time zone 'America/Fortaleza')::date and slot>now()
 and not exists(select from public.barber_appointments a where a.shop_id=p_shop and a.staff_id=f.id and a.status in ('scheduled','completed') and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(slot,slot+make_interval(mins=>q.duration),'[)'))
 order by slot
$$;
create or replace function barber_private.slot_times(p_shop uuid,p_service uuid,p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select * from barber_private.multi_slots(p_shop,array[p_service],p_staff,p_day)
$$;
create function public.barber_multi_public_slots(p_slug text,p_services uuid[],p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from public.barbershops b cross join lateral barber_private.multi_slots(b.id,p_services,p_staff,p_day) slot
 where b.id=barber_private.public_shop(p_slug) and b.online_booking_enabled and p_day between (now() at time zone 'America/Fortaleza')::date and (now() at time zone 'America/Fortaleza')::date+60
$$;
create function public.barber_multi_available_days(p_slug text,p_services uuid[],p_staff uuid) returns setof date language sql stable security definer set search_path='' as $$
 select day::date from public.barbershops b cross join lateral generate_series((now() at time zone 'America/Fortaleza')::date,(now() at time zone 'America/Fortaleza')::date+60,interval '1 day') day
 where b.id=barber_private.public_shop(p_slug) and b.online_booking_enabled and exists(select from barber_private.multi_slots(b.id,p_services,p_staff,day::date)) order by day
$$;
create function public.barber_multi_staff_slots(p_shop uuid,p_services uuid[],p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from barber_private.multi_slots(p_shop,p_services,p_staff,p_day) slot where public.barber_can(p_shop,array['owner','manager','reception'])
$$;
create or replace function barber_private.validate_appointment() returns trigger language plpgsql security definer set search_path='' as $$
declare q record; booking_day date; start_time time; end_time time;
begin
 if tg_op='UPDATE' then
  if old.status<>'scheduled' or new.status not in ('completed','cancelled','no_show') or (new.status='completed' and new.payment_method is null) or (new.status<>'completed' and new.payment_method is not null) then raise exception 'Invalid transition';end if;
  return new;
 end if;
 perform 1 from public.barbershops where id=new.shop_id for share;
 new.service_ids:=coalesce(new.service_ids,array[new.service_id]);
 if new.service_ids[1] is distinct from new.service_id then raise exception 'Invalid primary service';end if;
 select * into strict q from barber_private.service_quote(new.shop_id,new.service_ids);
 if not exists(select from public.barber_staff where shop_id=new.shop_id and id=new.staff_id and active) then raise exception 'Inactive staff';end if;
 new.ends_at:=new.starts_at+make_interval(mins=>q.duration);new.price_cents:=q.price;new.service_lines:=q.lines;
 booking_day:=(new.starts_at at time zone 'America/Fortaleza')::date;
 start_time:=(new.starts_at at time zone 'America/Fortaleza')::time;end_time:=(new.ends_at at time zone 'America/Fortaleza')::time;
 if new.starts_at<now() or booking_day<>(new.ends_at at time zone 'America/Fortaleza')::date or not exists(select from barber_private.staff_ranges(new.shop_id,new.staff_id,booking_day) r where start_time>=r.opens_at and end_time<=r.closes_at) then raise exception 'Unavailable time';end if;
 return new;
end $$;
create function public.barber_book_services(p_shop uuid,p_customer uuid,p_services uuid[],p_staff uuid,p_start timestamptz) returns uuid language plpgsql security invoker set search_path='' as $$
declare appointment uuid;
begin
 insert into public.barber_appointments(shop_id,customer_id,service_id,service_ids,staff_id,starts_at,ends_at,price_cents)
 values(p_shop,p_customer,p_services[1],p_services,p_staff,p_start,p_start+interval '1 minute',0) returning id into appointment;
 return appointment;
end $$;
create function public.barber_book_new_customer_services(p_shop uuid,p_name text,p_phone text,p_email text,p_services uuid[],p_staff uuid,p_start timestamptz) returns uuid language plpgsql security invoker set search_path='' as $$
declare cid uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege;end if;
 insert into public.barber_customers(shop_id,name,phone,email) values(p_shop,trim(p_name),p_phone,p_email) returning id into cid;
 return public.barber_book_services(p_shop,cid,p_services,p_staff,p_start);
end $$;
create function public.barber_customer_book_services(p_slug text,p_services uuid[],p_staff uuid,p_start timestamptz) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid:=barber_private.public_shop(p_slug);cid uuid;minutes int;
begin
 select customer_id into cid from barber_private.customer_accounts where shop_id=sid and user_id=auth.uid();
 if cid is null then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
 select duration into strict minutes from barber_private.service_quote(sid,p_services);
 if not exists(select from public.barber_multi_public_slots(p_slug,p_services,p_staff,(p_start at time zone 'America/Fortaleza')::date) slot where slot=p_start)
 or exists(select from public.barber_appointments a where a.shop_id=sid and a.customer_id=cid and a.status='scheduled' and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(p_start,p_start+make_interval(mins=>minutes),'[)')) then raise exception 'Unavailable time';end if;
 return public.barber_book_services(sid,cid,p_services,p_staff,p_start);
end $$;
create or replace function public.barber_customer_dashboard(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',c.name,'points',barber_private.points_balance(c.shop_id,c.id),'appointments',
 coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'starts_at',a.starts_at,'ends_at',a.ends_at,'status',a.status,'price_cents',a.price_cents,'service',(select string_agg(x.line->>'name',', ' order by x.position) from jsonb_array_elements(a.service_lines) with ordinality x(line,position)),'staff',f.name) order by a.starts_at desc)
 from (select * from public.barber_appointments where shop_id=c.shop_id and customer_id=c.id order by starts_at desc limit 100) a join public.barber_staff f on f.id=a.staff_id and f.shop_id=a.shop_id),'[]'))
 from barber_private.customer_accounts u join public.barber_customers c on c.id=u.customer_id and c.shop_id=u.shop_id
 where u.shop_id=barber_private.public_shop(p_slug) and u.user_id=auth.uid()
$$;
create table barber_private.package_usage(
 appointment_id uuid not null references public.barber_appointments(id),service_id uuid not null,shop_id uuid not null,sale_id uuid not null,
 allocated_cents int not null check(allocated_cents>=0),primary key(appointment_id,service_id),
 foreign key(shop_id,sale_id) references public.barber_package_sales(shop_id,id));
insert into barber_private.package_usage
 select a.id,a.service_id,a.shop_id,p.id,p.price_cents/p.credits from public.barber_appointments a join public.barber_package_sales p on a.shop_id=p.shop_id and a.package_sale_id=p.id where a.status='completed' and a.payment_method='PACKAGE';
create or replace function barber_private.consume_package() returns trigger language plpgsql security definer set search_path='' as $$
declare svc uuid; sale public.barber_package_sales; portion int;
begin
 if new.status='completed' and old.status='scheduled' and new.payment_method='PACKAGE' then
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,0));
  foreach svc in array new.service_ids loop
   select * into sale from public.barber_package_sales where shop_id=new.shop_id and customer_id=new.customer_id and svc=any(service_ids) and purchased_at<=now() and expires_at>now() and used<credits order by expires_at,id limit 1 for update;
   if not found then raise exception 'No eligible package credit for all services';end if;
   portion:=sale.price_cents/sale.credits+case when sale.used<sale.price_cents%sale.credits then 1 else 0 end;
   update public.barber_package_sales set used=used+1 where id=sale.id and shop_id=new.shop_id;
   insert into barber_private.package_usage values(new.id,svc,new.shop_id,sale.id,portion);
   if new.package_sale_id is null then new.package_sale_id:=sale.id;end if;
  end loop;
 end if;
 return new;
end $$;
revoke all on function public.barber_save_staff_hours(uuid,uuid,jsonb),public.barber_multi_staff_slots(uuid,uuid[],uuid,date),public.barber_book_services(uuid,uuid,uuid[],uuid,timestamptz),public.barber_book_new_customer_services(uuid,text,text,text,uuid[],uuid,timestamptz),public.barber_customer_book_services(text,uuid[],uuid,timestamptz) from public,anon;
grant execute on function public.barber_save_staff_hours(uuid,uuid,jsonb),public.barber_multi_staff_slots(uuid,uuid[],uuid,date),public.barber_book_services(uuid,uuid,uuid[],uuid,timestamptz),public.barber_book_new_customer_services(uuid,text,text,text,uuid[],uuid,timestamptz),public.barber_customer_book_services(text,uuid[],uuid,timestamptz) to authenticated;
revoke all on function public.barber_multi_public_slots(text,uuid[],uuid,date),public.barber_multi_available_days(text,uuid[],uuid) from public;
grant execute on function public.barber_multi_public_slots(text,uuid[],uuid,date),public.barber_multi_available_days(text,uuid[],uuid) to anon,authenticated;
revoke all on all functions in schema barber_private from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
