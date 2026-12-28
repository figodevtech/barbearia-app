begin;

alter policy own_read on public.barber_appointments to authenticated using (
 public.barber_can(shop_id, array['owner','manager','reception'])
 or public.barber_my_staff(shop_id) = staff_id
);

alter policy own_read on public.barber_staff to authenticated using (
 public.barber_can(shop_id, array['owner','manager','reception'])
 or public.barber_my_staff(shop_id) = id
);

alter policy staff_hours_read on public.barber_staff_hours to authenticated using (
 public.barber_can(shop_id, array['owner','manager','reception'])
 or public.barber_my_staff(shop_id) = staff_id
);

create index if not exists barber_appointments_staff_customer_idx
 on public.barber_appointments(shop_id, staff_id, customer_id);

alter policy own_read on public.barber_customers to authenticated using (
 public.barber_can(shop_id, array['owner','manager','reception'])
 or exists (
  select from public.barber_appointments a
  where a.shop_id = barber_customers.shop_id
   and a.customer_id = barber_customers.id
   and a.staff_id = public.barber_my_staff(barber_customers.shop_id)
 )
);

create function public.barber_save_team_access(p_shop uuid, p_email text, p_role text, p_staff uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare member_id uuid;
begin
 if not public.barber_can(p_shop, array['owner'])
  or p_role is null or p_role not in ('manager','barber','reception') then
  raise insufficient_privilege;
 end if;
 if p_role = 'barber' then
  if p_staff is null or not exists (
   select from public.barber_staff where shop_id = p_shop and id = p_staff and active
  ) then raise insufficient_privilege; end if;
 elsif p_staff is not null then
  raise insufficient_privilege;
 end if;

 perform public.barber_grant_member(p_shop, p_email, p_role);
 if p_role = 'barber' then
  select id into strict member_id from public.barber_list_members(p_shop)
   where lower(email) = lower(trim(p_email));
  perform public.barber_link_staff_member(p_shop, member_id, p_staff);
 end if;
end $$;
revoke all on function public.barber_save_team_access(uuid,text,text,uuid) from public,anon;
grant execute on function public.barber_save_team_access(uuid,text,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
