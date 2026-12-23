begin;
create table barber_private.package_subscriptions(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null,customer_id uuid not null,plan_id uuid not null,
 status text not null default 'pending' check(status in ('pending','active','cancelled')),
 name text not null,price_cents int not null check(price_cents>=0),credits int not null check(credits>0),service_ids uuid[] not null,
 current_sale_id uuid,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 foreign key(shop_id,customer_id) references public.barber_customers(shop_id,id),
 foreign key(shop_id,plan_id) references public.barber_package_plans(shop_id,id),
 foreign key(shop_id,current_sale_id) references public.barber_package_sales(shop_id,id));
create unique index package_subscription_open on barber_private.package_subscriptions(shop_id,customer_id,plan_id) where status<>'cancelled';
create unique index package_subscription_sale on barber_private.package_subscriptions(current_sale_id) where current_sale_id is not null;
create index on barber_private.package_subscriptions(shop_id,status,created_at);
create function public.barber_request_package(p_slug text,p_plan uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid:=barber_private.public_shop(p_slug);cid uuid;plan public.barber_package_plans;subscription barber_private.package_subscriptions;existing_sale public.barber_package_sales;result uuid;
begin
 select customer_id into cid from barber_private.customer_accounts where shop_id=sid and user_id=auth.uid();
 if cid is null then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
 select * into strict plan from public.barber_package_plans where shop_id=sid and id=p_plan and active;
 select * into subscription from barber_private.package_subscriptions where shop_id=sid and customer_id=cid and plan_id=p_plan and status<>'cancelled' for update;
 if found then
  if subscription.status='pending' or exists(select from public.barber_package_sales where shop_id=sid and id=subscription.current_sale_id and expires_at>now()) then return subscription.id;end if;
  update barber_private.package_subscriptions set status='pending',name=plan.name,price_cents=plan.price_cents,credits=plan.credits,service_ids=plan.service_ids,updated_at=now() where id=subscription.id;
  return subscription.id;
 end if;
 select s.* into subscription from barber_private.package_subscriptions s join public.barber_package_sales p on p.shop_id=s.shop_id and p.id=s.current_sale_id
 where s.shop_id=sid and s.customer_id=cid and s.plan_id=p_plan and s.status='cancelled' and p.expires_at>now() order by p.expires_at desc limit 1 for update of s;
 if found then
  update barber_private.package_subscriptions set status='active',updated_at=now() where id=subscription.id;
  return subscription.id;
 end if;
 select * into existing_sale from public.barber_package_sales p where p.shop_id=sid and p.customer_id=cid and p.plan_id=p_plan and p.expires_at>now()
 and not exists(select from barber_private.package_subscriptions s where s.current_sale_id=p.id) order by p.expires_at desc limit 1;
 if found then
  insert into barber_private.package_subscriptions(shop_id,customer_id,plan_id,status,name,price_cents,credits,service_ids,current_sale_id)
  values(sid,cid,p_plan,'active',existing_sale.name,existing_sale.price_cents,existing_sale.credits,existing_sale.service_ids,existing_sale.id) returning id into result;
 else
  insert into barber_private.package_subscriptions(shop_id,customer_id,plan_id,name,price_cents,credits,service_ids)
  values(sid,cid,p_plan,plan.name,plan.price_cents,plan.credits,plan.service_ids) returning id into result;
 end if;
 return result;
end $$;
create function public.barber_confirm_package_subscription(p_shop uuid,p_subscription uuid,p_payment text) returns uuid language plpgsql security definer set search_path='' as $$
declare s barber_private.package_subscriptions;cid uuid;sale uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege;end if;
 select customer_id into cid from barber_private.package_subscriptions where shop_id=p_shop and id=p_subscription;
 if cid is null then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
 select * into strict s from barber_private.package_subscriptions where shop_id=p_shop and id=p_subscription for update;
 if s.status='active' and s.current_sale_id is not null then return s.current_sale_id;end if;
 if s.status<>'pending' then raise exception 'Subscription not pending';end if;
 insert into public.barber_package_sales(shop_id,customer_id,plan_id,name,price_cents,credits,service_ids,expires_at,payment_method)
 values(p_shop,cid,s.plan_id,s.name,s.price_cents,s.credits,s.service_ids,now()+interval '1 month',p_payment) returning id into sale;
 update barber_private.package_subscriptions set status='active',current_sale_id=sale,updated_at=now() where id=s.id;
 return sale;
end $$;
create or replace function public.barber_sell_package(p_shop uuid,p_plan uuid,p_customer uuid,p_payment text) returns uuid language plpgsql security definer set search_path='' as $$
declare p public.barber_package_plans; result uuid; subscription barber_private.package_subscriptions;
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_customer::text,0));
 select * into subscription from barber_private.package_subscriptions where shop_id=p_shop and customer_id=p_customer and plan_id=p_plan and status<>'cancelled';
 if found and subscription.status='pending' then return public.barber_confirm_package_subscription(p_shop,subscription.id,p_payment);end if;
 if found and exists(select from public.barber_package_sales where shop_id=p_shop and id=subscription.current_sale_id and expires_at>now()) then raise exception 'Subscription already active';end if;
 select * into strict p from public.barber_package_plans where shop_id=p_shop and id=p_plan and active;
 insert into public.barber_package_sales(shop_id,customer_id,plan_id,name,price_cents,credits,service_ids,expires_at,payment_method)
 values(p_shop,p_customer,p.id,p.name,p.price_cents,p.credits,p.service_ids,now()+interval '1 month',p_payment) returning id into result;
 if subscription.id is not null then update barber_private.package_subscriptions set status='active',name=p.name,price_cents=p.price_cents,credits=p.credits,service_ids=p.service_ids,current_sale_id=result,updated_at=now() where id=subscription.id;end if;
 return result;
end $$;
create function public.barber_cancel_customer_subscription(p_slug text,p_subscription uuid) returns void language plpgsql security definer set search_path='' as $$
declare sid uuid:=barber_private.public_shop(p_slug);cid uuid;
begin
 select customer_id into cid from barber_private.customer_accounts where shop_id=sid and user_id=auth.uid();
 if cid is null then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
 update barber_private.package_subscriptions set status='cancelled',updated_at=now() where shop_id=sid and customer_id=cid and id=p_subscription and status<>'cancelled';
 if not found then raise insufficient_privilege;end if;
end $$;
create function public.barber_cancel_package_subscription(p_shop uuid,p_subscription uuid) returns void language plpgsql security definer set search_path='' as $$
declare cid uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager','reception']) then raise insufficient_privilege;end if;
 select customer_id into cid from barber_private.package_subscriptions where shop_id=p_shop and id=p_subscription;
 if cid is null then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
 update barber_private.package_subscriptions set status='cancelled',updated_at=now() where shop_id=p_shop and id=p_subscription and status<>'cancelled';
 if not found then raise insufficient_privilege;end if;
end $$;
create function public.barber_customer_subscriptions(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'plan_id',s.plan_id,'name',s.name,'price_cents',s.price_cents,'credits',s.credits,'status',
 case when s.status='active' and p.expires_at<=now() then 'expired' else s.status end,'expires_at',p.expires_at,'used',p.used,'sale_id',p.id) order by s.updated_at desc),'[]')
 from barber_private.package_subscriptions s join barber_private.customer_accounts c on c.shop_id=s.shop_id and c.customer_id=s.customer_id
 left join public.barber_package_sales p on p.shop_id=s.shop_id and p.id=s.current_sale_id
 where s.shop_id=barber_private.public_shop(p_slug) and c.user_id=auth.uid()
$$;
create function public.barber_list_package_subscriptions(p_shop uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'customer_id',s.customer_id,'name',s.name,'price_cents',s.price_cents,'credits',s.credits,'status',
 case when s.status='active' and p.expires_at<=now() then 'expired' else s.status end,'expires_at',p.expires_at,'used',p.used) order by s.updated_at desc),'[]')
 from barber_private.package_subscriptions s left join public.barber_package_sales p on p.shop_id=s.shop_id and p.id=s.current_sale_id
 where s.shop_id=p_shop and public.barber_can(p_shop,array['owner','manager','reception'])
$$;
revoke all on function public.barber_request_package(text,uuid),public.barber_confirm_package_subscription(uuid,uuid,text),public.barber_cancel_customer_subscription(text,uuid),public.barber_cancel_package_subscription(uuid,uuid),public.barber_customer_subscriptions(text),public.barber_list_package_subscriptions(uuid) from public,anon;
grant execute on function public.barber_request_package(text,uuid),public.barber_confirm_package_subscription(uuid,uuid,text),public.barber_cancel_customer_subscription(text,uuid),public.barber_cancel_package_subscription(uuid,uuid),public.barber_customer_subscriptions(text),public.barber_list_package_subscriptions(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
