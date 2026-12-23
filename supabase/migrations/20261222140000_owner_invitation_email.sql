begin;
create or replace function public.barber_provision(p_slug text,p_name text,p_email text,p_installation uuid,p_secret text,p_invite_hash text)
returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid; existing barber_private.installations;
begin
 select * into existing from barber_private.installations where installation_id=p_installation for update;
 if found then
  if existing.secret<>p_secret or not exists(select from public.barbershops where id=existing.shop_id and slug=p_slug) then raise insufficient_privilege;end if;
  if existing.claimed_at is null then
   update barber_private.installations set email=lower(trim(p_email)),invite_hash=p_invite_hash,invite_expires=now()+interval '7 days' where shop_id=existing.shop_id;
  end if;
  return existing.shop_id;
 end if;
 insert into public.barbershops(slug,name) values(p_slug,p_name) returning id into sid;
 insert into barber_private.installations(shop_id,installation_id,secret,invite_hash,email) values(sid,p_installation,p_secret,p_invite_hash,lower(trim(p_email)));
 return sid;
end $$;
create function public.barber_check_invite(p_hash text,p_email text) returns text language sql stable security definer set search_path='' as $$
 select coalesce((select case when claimed_at is not null then 'claimed' when invite_expires<=now() then 'expired'
 when email<>lower(trim(p_email)) then 'email' else 'ok' end
 from barber_private.installations where invite_hash=p_hash),'invalid')
$$;
revoke all on function public.barber_check_invite(text,text) from public,anon,authenticated;
grant execute on function public.barber_check_invite(text,text) to service_role;
notify pgrst,'reload schema';
commit;
