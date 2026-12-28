begin;

create table public.barber_schedule_blocks (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null, staff_id uuid not null,
 starts_at timestamptz not null, ends_at timestamptz not null, reason text not null default '',
 foreign key(shop_id,staff_id) references public.barber_staff(shop_id,id),
 check (ends_at > starts_at and char_length(reason) <= 120),
 exclude using gist (staff_id with =, tstzrange(starts_at,ends_at,'[)') with &&)
);
alter table public.barber_schedule_blocks enable row level security;
revoke all on public.barber_schedule_blocks from public,anon,authenticated;
grant select on public.barber_schedule_blocks to authenticated;
create policy schedule_blocks_read on public.barber_schedule_blocks for select to authenticated
 using (public.barber_can(shop_id,array['owner','manager','reception']) or public.barber_my_staff(shop_id)=staff_id);

create function barber_private.agenda_slots(p_shop uuid,p_staff uuid,p_day date,p_duration interval,p_ignore uuid)
returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from public.barber_staff f
 cross join lateral barber_private.staff_ranges(p_shop,p_staff,p_day) r
 cross join lateral generate_series((p_day+r.opens_at) at time zone 'America/Fortaleza',((p_day+r.closes_at) at time zone 'America/Fortaleza')-p_duration,interval '15 minutes') slot
 where f.shop_id=p_shop and f.id=p_staff and f.active and p_duration>interval '0'
 and p_day>=(now() at time zone 'America/Fortaleza')::date and slot>now()
 and not exists(select from public.barber_appointments a where a.shop_id=p_shop and a.staff_id=p_staff and a.id is distinct from p_ignore and a.status in ('scheduled','completed') and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(slot,slot+p_duration,'[)'))
 and not exists(select from public.barber_schedule_blocks b where b.shop_id=p_shop and b.staff_id=p_staff and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(slot,slot+p_duration,'[)'))
 order by slot
$$;

create or replace function barber_private.multi_slots(p_shop uuid,p_services uuid[],p_staff uuid,p_day date)
returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from barber_private.service_quote(p_shop,p_services) q
 cross join lateral barber_private.agenda_slots(p_shop,p_staff,p_day,make_interval(mins=>q.duration),null) slot
$$;

-- Executado após validate_appointment, que calcula ends_at e adquire o lock da loja.
create function barber_private.check_appointment_block() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.recorded_manually and exists(select from public.barber_schedule_blocks b where b.shop_id=new.shop_id and b.staff_id=new.staff_id and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')) then
  raise exception 'Horário bloqueado' using errcode='23P01';
 end if;
 return new;
end $$;
create trigger zz_appointment_block before insert on public.barber_appointments for each row execute function barber_private.check_appointment_block();

create function public.barber_add_schedule_block(p_shop uuid,p_staff uuid,p_start timestamptz,p_end timestamptz,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege; end if;
 perform 1 from public.barbershops where id=p_shop for update;
 if p_start is null or p_end is null or p_start<=now() or p_end<=p_start or not isfinite(p_end) or
    (p_start at time zone 'America/Fortaleza')::date<>(p_end at time zone 'America/Fortaleza')::date or
    not exists(select from public.barber_staff where shop_id=p_shop and id=p_staff and active) then
  raise exception 'Bloqueio inválido' using errcode='22023';
 end if;
 if exists(select from public.barber_appointments a where a.shop_id=p_shop and a.staff_id=p_staff and a.status in ('scheduled','completed') and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(p_start,p_end,'[)')) then
  raise exception 'Já existe atendimento nesse período' using errcode='23P01';
 end if;
 insert into public.barber_schedule_blocks(shop_id,staff_id,starts_at,ends_at,reason) values(p_shop,p_staff,p_start,p_end,coalesce(trim(p_reason),''));
end $$;

create function public.barber_remove_schedule_block(p_shop uuid,p_block uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege; end if;
 perform 1 from public.barbershops where id=p_shop for update;
 delete from public.barber_schedule_blocks where shop_id=p_shop and id=p_block;
end $$;

create function public.barber_reschedule_slots(p_shop uuid,p_appointment uuid,p_staff uuid,p_day date)
returns setof timestamptz language sql stable security definer set search_path='' as $$
 select slot from public.barber_appointments a
 cross join lateral barber_private.agenda_slots(p_shop,p_staff,p_day,a.ends_at-a.starts_at,a.id) slot
 where public.barber_can(p_shop,array['owner','manager','reception']) and a.shop_id=p_shop and a.id=p_appointment
 and a.status='scheduled' and a.starts_at>now()
 and not exists(select from public.barber_appointments other where other.shop_id=p_shop and other.customer_id=a.customer_id and other.id<>a.id and other.status='scheduled' and tstzrange(other.starts_at,other.ends_at,'[)') && tstzrange(slot,slot+(a.ends_at-a.starts_at),'[)'))
$$;

create function public.barber_reschedule(p_shop uuid,p_appointment uuid,p_staff uuid,p_start timestamptz,p_expected_start timestamptz,p_expected_staff uuid)
returns void language plpgsql security definer set search_path='' as $$
declare a public.barber_appointments;
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege; end if;
 -- A reserva pública bloqueia o cliente antes de inserir. Repete a mesma ordem.
 select * into a from public.barber_appointments where shop_id=p_shop and id=p_appointment;
 if not found then raise exception 'Agendamento indisponível' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(a.customer_id::text,0));
 perform 1 from public.barbershops where id=p_shop for update;
 select * into strict a from public.barber_appointments where shop_id=p_shop and id=p_appointment for update;
 if a.starts_at is distinct from p_expected_start or a.staff_id is distinct from p_expected_staff or
    not exists(select from public.barber_reschedule_slots(p_shop,p_appointment,p_staff,(p_start at time zone 'America/Fortaleza')::date) slot where slot=p_start) then
  raise exception 'Horário indisponível ou agendamento alterado' using errcode='23P01';
 end if;
 if (a.staff_id,a.starts_at) is distinct from (p_staff,p_start) then
  update public.barber_appointments set staff_id=p_staff,starts_at=p_start,ends_at=p_start+(a.ends_at-a.starts_at) where id=a.id;
 end if;
end $$;

create or replace function barber_private.validate_appointment() returns trigger language plpgsql security definer set search_path='' as $$
declare q record; booking_day date; start_time time; end_time time;
begin
 if tg_op='UPDATE' then
  -- Only the scoped rescheduling RPC has privileges to write these columns.
  if old.status='scheduled' and new.status='scheduled' and new.payment_method is not distinct from old.payment_method
     and (new.staff_id,new.starts_at,new.ends_at) is distinct from (old.staff_id,old.starts_at,old.ends_at) then
   return new;
  end if;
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

revoke all on function public.barber_add_schedule_block(uuid,uuid,timestamptz,timestamptz,text),public.barber_remove_schedule_block(uuid,uuid),public.barber_reschedule_slots(uuid,uuid,uuid,date),public.barber_reschedule(uuid,uuid,uuid,timestamptz,timestamptz,uuid) from public,anon;
grant execute on function public.barber_add_schedule_block(uuid,uuid,timestamptz,timestamptz,text),public.barber_remove_schedule_block(uuid,uuid),public.barber_reschedule_slots(uuid,uuid,uuid,date),public.barber_reschedule(uuid,uuid,uuid,timestamptz,timestamptz,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
