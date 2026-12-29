begin;

create table barber_private.appointment_reminders (
 appointment_id uuid not null references public.barber_appointments(id) on delete cascade,
 starts_at timestamptz not null,
 sent_at timestamptz not null default now(),
 primary key(appointment_id,starts_at)
);

create index if not exists barber_scheduled_reminder_window
 on public.barber_appointments(starts_at) where status='scheduled';

create function public.barber_due_appointment_reminders()
returns table(id uuid, starts_at timestamptz, email text, shop_name text, slug text, address text)
language sql stable security definer set search_path='' as $$
 with local_day as (
  select (now() at time zone 'America/Fortaleza')::date as today
 )
 select a.id,a.starts_at,u.email::text,b.name,b.slug,b.address
 from public.barber_appointments a
 join public.barbershops b on b.id=a.shop_id
 join barber_private.installations i on i.shop_id=a.shop_id
 join barber_private.customer_accounts c on c.shop_id=a.shop_id and c.customer_id=a.customer_id
 join auth.users u on u.id=c.user_id
 cross join local_day
 where a.status='scheduled'
  and a.starts_at >= ((local_day.today+1)::timestamp at time zone 'America/Fortaleza')
  and a.starts_at < ((local_day.today+2)::timestamp at time zone 'America/Fortaleza')
  and i.allowed and u.email_confirmed_at is not null and nullif(u.email,'') is not null
  and not exists (
   select from barber_private.appointment_reminders r
   where r.appointment_id=a.id and r.starts_at=a.starts_at
  )
 order by a.starts_at,a.id limit 100
$$;

create function public.barber_mark_appointment_reminded(p_id uuid,p_starts_at timestamptz)
returns void language sql security definer set search_path='' as $$
 insert into barber_private.appointment_reminders(appointment_id,starts_at)
 select a.id,p_starts_at from public.barber_appointments a where a.id=p_id
 on conflict do nothing
$$;

revoke all on function public.barber_due_appointment_reminders(),public.barber_mark_appointment_reminded(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.barber_due_appointment_reminders(),public.barber_mark_appointment_reminded(uuid,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
