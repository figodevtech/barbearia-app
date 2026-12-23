begin;
create or replace function barber_private.slot_times(p_shop uuid,p_service uuid,p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from public.barber_services s
 join public.barber_staff f on f.shop_id=s.shop_id and f.id=p_staff and f.active
 cross join lateral barber_private.open_ranges(p_shop,p_day) r
 cross join lateral generate_series((p_day+r.opens_at) at time zone 'America/Fortaleza',
 ((p_day+r.closes_at) at time zone 'America/Fortaleza')-make_interval(mins=>s.duration_minutes),interval '15 minutes') slot
 where s.shop_id=p_shop and s.id=p_service and s.active
 and p_day >= (now() at time zone 'America/Fortaleza')::date
 and slot>now() and not exists(select from public.barber_appointments a where a.shop_id=p_shop and a.staff_id=f.id and a.status in ('scheduled','completed')
 and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(slot,slot+make_interval(mins=>s.duration_minutes),'[)')) order by slot
$$;
create or replace function public.barber_public_slots(p_slug text,p_service uuid,p_staff uuid,p_day date) returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from public.barbershops b cross join lateral barber_private.slot_times(b.id,p_service,p_staff,p_day) slot
 where b.id=barber_private.public_shop(p_slug) and b.online_booking_enabled
 and p_day between (now() at time zone 'America/Fortaleza')::date and (now() at time zone 'America/Fortaleza')::date+60
$$;
commit;
