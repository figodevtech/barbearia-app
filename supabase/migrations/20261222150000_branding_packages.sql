begin;
alter table public.barbershops add column logo_data text check(logo_data is null or (length(logo_data)<=360000 and logo_data ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')),
 add column brand_color text not null default '#315e45' check(brand_color ~ '^#[0-9a-fA-F]{6}$');
grant update(logo_data,brand_color) on public.barbershops to authenticated;
create table public.barber_package_plans(
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.barbershops(id),
 name text not null check(length(name) between 2 and 100), price_cents integer not null check(price_cents>=0),
 credits int not null check(credits between 1 and 100), service_ids uuid[] not null check(cardinality(service_ids)>0),
 active boolean not null default true, unique(shop_id,id));
create table public.barber_package_sales(
 id uuid primary key default gen_random_uuid(), shop_id uuid not null, customer_id uuid not null, plan_id uuid not null,
 name text not null, price_cents int not null check(price_cents>=0), credits int not null check(credits>0),
 service_ids uuid[] not null, used int not null default 0 check(used>=0 and used<=credits),
 purchased_at timestamptz not null default now(), expires_at timestamptz not null,
 payment_method text not null check(payment_method in ('PIX','CASH','CREDIT','DEBIT','OTHER')),
 foreign key(shop_id,customer_id) references public.barber_customers(shop_id,id),
 foreign key(shop_id,plan_id) references public.barber_package_plans(shop_id,id), unique(shop_id,id));
create index on public.barber_package_sales(shop_id,customer_id,expires_at);
alter table public.barber_package_plans enable row level security;
alter table public.barber_package_sales enable row level security;
revoke all on public.barber_package_plans,public.barber_package_sales from public,anon,authenticated;
grant select on public.barber_package_plans,public.barber_package_sales to authenticated;
create policy package_plan_read on public.barber_package_plans for select to authenticated using(public.barber_can(shop_id,array['owner','manager','reception']));
create policy package_sale_read on public.barber_package_sales for select to authenticated using(public.barber_can(shop_id,array['owner','manager','reception']));
create function public.barber_save_package(p_shop uuid,p_id uuid,p_name text,p_price int,p_credits int,p_services uuid[],p_active boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 if cardinality(p_services) is null or cardinality(p_services)=0 or exists(select from unnest(p_services) svc(service_id) where not exists(select from public.barber_services s where s.shop_id=p_shop and s.id=svc.service_id)) then raise exception 'Invalid services';end if;
 if p_id is null then insert into public.barber_package_plans(shop_id,name,price_cents,credits,service_ids,active) values(p_shop,p_name,p_price,p_credits,p_services,p_active) returning id into result;
 else update public.barber_package_plans set name=p_name,price_cents=p_price,credits=p_credits,service_ids=p_services,active=p_active where shop_id=p_shop and id=p_id returning id into result;end if;
 if result is null then raise insufficient_privilege;end if;
 return result;
end $$;
create function public.barber_sell_package(p_shop uuid,p_plan uuid,p_customer uuid,p_payment text) returns uuid language plpgsql security definer set search_path='' as $$
declare p public.barber_package_plans; result uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege;end if;
 select * into strict p from public.barber_package_plans where shop_id=p_shop and id=p_plan and active;
 insert into public.barber_package_sales(shop_id,customer_id,plan_id,name,price_cents,credits,service_ids,expires_at,payment_method)
 values(p_shop,p_customer,p.id,p.name,p.price_cents,p.credits,p.service_ids,now()+interval '1 month',p_payment) returning id into result;
 return result;
end $$;
alter table public.barber_appointments drop constraint barber_appointments_payment_method_check;
alter table public.barber_appointments add constraint barber_appointments_payment_method_check check(payment_method in ('PIX','CASH','CREDIT','DEBIT','OTHER','PACKAGE'));
alter table public.barber_appointments add column package_sale_id uuid;
alter table public.barber_appointments add foreign key(shop_id,package_sale_id) references public.barber_package_sales(shop_id,id);
create function barber_private.consume_package() returns trigger language plpgsql security definer set search_path='' as $$
declare sale uuid;
begin
 if new.status='completed' and new.payment_method='PACKAGE' then
  select id into sale from public.barber_package_sales where shop_id=new.shop_id and customer_id=new.customer_id and new.service_id=any(service_ids)
  and purchased_at<=now() and expires_at>now() and used<credits order by expires_at,id limit 1 for update;
  if sale is null then raise exception 'No eligible package credit';end if;
  update public.barber_package_sales set used=used+1 where id=sale and shop_id=new.shop_id;
  new.package_sale_id:=sale;
 end if;
 return new;
end $$;
create trigger consume_package before update of status on public.barber_appointments for each row execute function barber_private.consume_package();
create or replace function public.barber_public_menu(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',b.name,'phone',b.phone,'address',b.address,'open_time',b.open_time,'close_time',b.close_time,
 'logo_data',b.logo_data,'brand_color',b.brand_color,
 'online_booking_enabled',b.online_booking_enabled,'loyalty_enabled',b.loyalty_enabled,'loyalty_goal',b.loyalty_goal,'loyalty_reward',b.loyalty_reward,
 'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'price_cents',s.price_cents,'duration_minutes',s.duration_minutes) order by s.name) from public.barber_services s where s.shop_id=b.id and s.active),'[]'),
 'staff',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name) from public.barber_staff s where s.shop_id=b.id and s.active),'[]'),
 'packages',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'price_cents',p.price_cents,'credits',p.credits,'services',(select jsonb_agg(s.name order by s.name) from public.barber_services s where s.shop_id=b.id and s.id=any(p.service_ids))) order by p.name) from public.barber_package_plans p where p.shop_id=b.id and p.active),'[]'))
 from public.barbershops b where b.id=barber_private.public_shop(p_slug)
$$;
create function public.barber_customer_packages(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'credits',p.credits,'used',p.used,'expires_at',p.expires_at) order by p.expires_at),'[]')
 from public.barber_package_sales p join barber_private.customer_accounts c on c.shop_id=p.shop_id and c.customer_id=p.customer_id
 where c.shop_id=barber_private.public_shop(p_slug) and c.user_id=auth.uid() and p.expires_at>now()
$$;
revoke all on function public.barber_save_package(uuid,uuid,text,int,int,uuid[],boolean),public.barber_sell_package(uuid,uuid,uuid,text),public.barber_customer_packages(text) from public,anon;
grant execute on function public.barber_save_package(uuid,uuid,text,int,int,uuid[],boolean),public.barber_sell_package(uuid,uuid,uuid,text),public.barber_customer_packages(text) to authenticated;
revoke all on function barber_private.consume_package() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
