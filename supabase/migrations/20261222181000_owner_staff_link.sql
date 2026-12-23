begin;
create or replace function public.barber_link_staff_member(p_shop uuid,p_user uuid,p_staff uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.barber_can(p_shop,array['owner']) then raise insufficient_privilege;end if;
 if not exists(select from public.barber_members where shop_id=p_shop and user_id=p_user and role in ('owner','barber') and active) then raise insufficient_privilege;end if;
 if p_staff is null then delete from barber_private.staff_member_links where shop_id=p_shop and user_id=p_user;
 else insert into barber_private.staff_member_links values(p_shop,p_user,p_staff) on conflict(shop_id,user_id) do update set staff_id=excluded.staff_id;end if;
end $$;
commit;
