begin;

create or replace function public.barber_save_package(p_shop uuid,p_id uuid,p_name text,p_price int,p_credits int,p_services uuid[],p_active boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege; end if;
 if cardinality(p_services) is null or cardinality(p_services)=0 or exists (
  select from unnest(p_services) svc(service_id) where not exists (
   select from public.barber_services s where s.shop_id=p_shop and s.id=svc.service_id
  )
 ) then raise exception 'Invalid services'; end if;

 if p_id is null then
  insert into public.barber_package_plans(shop_id,name,price_cents,credits,service_ids,active)
   values(p_shop,p_name,p_price,p_credits,p_services,coalesce(p_active,true)) returning id into result;
 else
  update public.barber_package_plans
   set name=p_name,price_cents=p_price,credits=p_credits,service_ids=p_services,active=coalesce(p_active,active)
   where shop_id=p_shop and id=p_id returning id into result;
 end if;
 if result is null then raise insufficient_privilege; end if;
 return result;
end $$;

create function public.barber_set_package_active(p_shop uuid,p_plan uuid,p_active boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner','manager']) or p_active is null then raise insufficient_privilege; end if;
 update public.barber_package_plans set active=p_active where shop_id=p_shop and id=p_plan;
 if not found then raise insufficient_privilege; end if;
end $$;
revoke all on function public.barber_set_package_active(uuid,uuid,boolean) from public,anon;
grant execute on function public.barber_set_package_active(uuid,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
