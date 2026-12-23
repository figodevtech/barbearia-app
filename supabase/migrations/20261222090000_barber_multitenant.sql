begin;
set local search_path=public,extensions;
create extension if not exists btree_gist with schema extensions;
create schema if not exists barber_private;
revoke all on schema barber_private from public,anon,authenticated;
create table public.barbershops(
 id uuid primary key default gen_random_uuid(), slug text not null unique check(slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
 name text not null, phone text, address text, open_time time not null default '09:00', close_time time not null default '19:00',
 created_at timestamptz not null default now(), check(open_time < close_time));
create table barber_private.installations(
 shop_id uuid primary key references public.barbershops(id), installation_id uuid unique not null, secret text not null,
 allowed boolean not null default false, checked_at timestamptz, invite_hash text not null, email text not null,
 invite_expires timestamptz not null default now()+interval '7 days', claimed_at timestamptz);
create table public.barber_members(
 shop_id uuid not null references public.barbershops(id), user_id uuid not null references auth.users(id),
 role text not null check(role in ('owner','manager','barber','reception')), active boolean not null default true,
 primary key(shop_id,user_id));
create table public.barber_services(
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.barbershops(id),
 name text not null check(length(name) between 2 and 100), duration_minutes int not null check(duration_minutes between 5 and 240),
 price_cents int not null check(price_cents>=0), active boolean not null default true, unique(shop_id,id));
create table public.barber_staff(
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.barbershops(id),
 name text not null check(length(name) between 2 and 100), commission_percent numeric not null default 0 check(commission_percent between 0 and 100),
 active boolean not null default true, unique(shop_id,id));
create table public.barber_customers(
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.barbershops(id),
 name text not null check(length(name) between 2 and 100), phone text, email text, unique(shop_id,id));
create table public.barber_appointments(
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.barbershops(id),
 customer_id uuid not null, service_id uuid not null, staff_id uuid not null,
 starts_at timestamptz not null, ends_at timestamptz not null, price_cents integer not null check(price_cents>=0),
 status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled','no_show')),
 payment_method text check(payment_method in ('PIX','CASH','CREDIT','DEBIT','OTHER')),
 created_at timestamptz not null default now(),
 foreign key(shop_id,customer_id) references public.barber_customers(shop_id,id),
 foreign key(shop_id,service_id) references public.barber_services(shop_id,id),
 foreign key(shop_id,staff_id) references public.barber_staff(shop_id,id),
 check(starts_at<ends_at),
 exclude using gist(staff_id with =, tstzrange(starts_at,ends_at,'[)') with &&) where(status in ('scheduled','completed')));
create index on public.barber_appointments(shop_id,starts_at);
create table public.barber_expenses (
 id uuid primary key default gen_random_uuid(),shop_id uuid not null references public.barbershops(id),
 description text not null, amount_cents integer not null check(amount_cents>0), expense_date date not null default current_date);

create function public.barber_can(p_shop uuid,p_roles text[] default null,p_billing boolean default true)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.barber_members m join barber_private.installations i on i.shop_id=m.shop_id
 where m.shop_id=p_shop and m.user_id=auth.uid() and m.active and (p_roles is null or m.role=any(p_roles))
 and (not p_billing or (i.allowed and i.checked_at>now()-interval '10 minutes')))
$$;
revoke all on function public.barber_can(uuid,text[],boolean) from public,anon;
grant execute on function public.barber_can(uuid,text[],boolean) to authenticated;
alter table public.barbershops enable row level security;
alter table public.barber_members enable row level security;
create policy shop_read on public.barbershops for select to authenticated using(public.barber_can(id,null,false));
create policy shop_update on public.barbershops for update to authenticated using(public.barber_can(id,array['owner','manager'])) with check(public.barber_can(id,array['owner','manager']));
create policy member_read on public.barber_members for select to authenticated using(user_id=auth.uid() or public.barber_can(shop_id,array['owner','manager'],false));
revoke all on public.barbershops,public.barber_members from anon,authenticated;
grant select on public.barbershops,public.barber_members to authenticated;
grant update(name,phone,address,open_time,close_time) on public.barbershops to authenticated;
do $$ declare tbl text; begin
 foreach tbl in array array['barber_services','barber_staff','barber_customers','barber_appointments','barber_expenses'] loop
 execute format('alter table public.%I enable row level security',tbl);
 execute format('revoke all on public.%I from anon,authenticated',tbl);
 execute format('grant select,insert,update on public.%I to authenticated',tbl);
 execute format('create policy own_read on public.%I for select to authenticated using(public.barber_can(shop_id,%s))',tbl,
 case when tbl='barber_expenses' then 'array[''owner'',''manager'']' else 'null' end);
 execute format('create policy own_insert on public.%I for insert to authenticated with check(public.barber_can(shop_id,%s))',tbl,
 case when tbl in ('barber_services','barber_staff','barber_expenses') then 'array[''owner'',''manager'']' else 'array[''owner'',''manager'',''reception'']' end);
 execute format('create policy own_update on public.%I for update to authenticated using(public.barber_can(shop_id,%s)) with check(public.barber_can(shop_id,%s))',tbl,
 case when tbl in ('barber_services','barber_staff','barber_expenses') then 'array[''owner'',''manager'']' else 'array[''owner'',''manager'',''reception'']' end,
 case when tbl in ('barber_services','barber_staff','barber_expenses') then 'array[''owner'',''manager'']' else 'array[''owner'',''manager'',''reception'']' end);
 end loop;
end $$;
-- Scheduling validates the service and derives duration and price from the stored service.
create function public.barber_book(p_shop uuid,p_customer uuid,p_service uuid,p_staff uuid,p_start timestamptz)
returns uuid language plpgsql security invoker set search_path='' as $$
declare s public.barber_services; shop public.barbershops; appointment uuid; finish timestamptz;
begin
 select * into strict s from public.barber_services where shop_id=p_shop and id=p_service and active;
 select * into strict shop from public.barbershops where id=p_shop;
 if not exists(select from public.barber_staff where shop_id=p_shop and id=p_staff and active) then raise exception 'Profissional indisponível'; end if;
 finish:=p_start+make_interval(mins=>s.duration_minutes);
 if p_start<now() or (p_start at time zone 'America/Fortaleza')::time<shop.open_time or
 (finish at time zone 'America/Fortaleza')::time>shop.close_time or
 (p_start at time zone 'America/Fortaleza')::date<>(finish at time zone 'America/Fortaleza')::date then raise exception 'Horário inválido';end if;
 insert into public.barber_appointments(shop_id,customer_id,service_id,staff_id,starts_at,ends_at,price_cents)
 values(p_shop,p_customer,p_service,p_staff,p_start,finish,s.price_cents) returning id into appointment;
 return appointment;
end $$;
-- Public menu exposes only shop identity and active services.
create function public.barber_public_menu(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',b.name,'phone',b.phone,'address',b.address,'services',
 coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'price_cents',s.price_cents,'duration_minutes',s.duration_minutes) order by s.name)
 from public.barber_services s where s.shop_id=b.id and s.active),'[]'))
 from public.barbershops b join barber_private.installations i on i.shop_id=b.id where b.slug=p_slug and i.claimed_at is not null and i.allowed and i.checked_at>now()-interval '10 minutes'
$$;
create function public.barber_provision(p_slug text,p_name text,p_email text,p_installation uuid,p_secret text,p_invite_hash text)
returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select shop_id into sid from barber_private.installations where installation_id=p_installation;
 if sid is not null then return sid;end if;
 insert into public.barbershops(slug,name) values(p_slug,p_name) returning id into sid;
 insert into barber_private.installations(shop_id,installation_id,secret,invite_hash,email) values(sid,p_installation,p_secret,p_invite_hash,lower(p_email));
 return sid;
end $$;
create function public.barber_claim(p_hash text) returns uuid language plpgsql security definer set search_path='' as $$
declare i barber_private.installations; uid uuid:=auth.uid();
begin
 select * into strict i from barber_private.installations where invite_hash=p_hash and claimed_at is null and invite_expires>now() for update;
 if uid is null or not exists(select from auth.users where id=uid and email_confirmed_at is not null and lower(email)=i.email) then raise insufficient_privilege;end if;
 insert into public.barber_members values(i.shop_id,uid,'owner',true);
 update barber_private.installations set claimed_at=now() where shop_id=i.shop_id;
 return i.shop_id;
end $$;
create function public.barber_connection(p_shop uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('installation',installation_id,'secret',secret) from barber_private.installations where shop_id=p_shop
$$;
create function public.barber_sync(p_shop uuid,p_allowed boolean) returns void language sql security definer set search_path='' as $$
 update barber_private.installations set allowed=p_allowed,checked_at=now() where shop_id=p_shop
$$;
revoke all on function public.barber_provision(text,text,text,uuid,text,text),public.barber_connection(uuid),public.barber_sync(uuid,boolean) from public,anon,authenticated;
grant execute on function public.barber_provision(text,text,text,uuid,text,text),public.barber_connection(uuid),public.barber_sync(uuid,boolean) to service_role;
revoke all on function public.barber_claim(text),public.barber_book(uuid,uuid,uuid,uuid,timestamptz) from public,anon;
grant execute on function public.barber_claim(text),public.barber_book(uuid,uuid,uuid,uuid,timestamptz) to authenticated;
revoke all on function public.barber_public_menu(text) from public;
grant execute on function public.barber_public_menu(text) to anon,authenticated;
commit;
