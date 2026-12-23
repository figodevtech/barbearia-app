begin;
-- Shop identity and primary keys are immutable for authenticated callers.
revoke update on public.barber_services,public.barber_staff,public.barber_customers,public.barber_expenses from authenticated;
grant update(name,duration_minutes,price_cents,active) on public.barber_services to authenticated;
grant update(name,commission_percent,active) on public.barber_staff to authenticated;
grant update(name,phone,email) on public.barber_customers to authenticated;
grant update(description,amount_cents,expense_date) on public.barber_expenses to authenticated;
-- Retry provisioning after transient network failures. A redeemed invitation stays redeemed.
create or replace function public.barber_provision(p_slug text,p_name text,p_email text,p_installation uuid,p_secret text,p_invite_hash text)
returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid; existing barber_private.installations;
begin
 select * into existing from barber_private.installations where installation_id=p_installation for update;
 if found then
 if existing.secret<>p_secret or existing.email<>lower(p_email) or not exists(select from public.barbershops where id=existing.shop_id and slug=p_slug) then raise insufficient_privilege;end if;
 if existing.claimed_at is null then update barber_private.installations set invite_hash=p_invite_hash,invite_expires=now()+interval '7 days' where shop_id=existing.shop_id; end if;
 return existing.shop_id;
 end if;
 insert into public.barbershops(slug,name) values(p_slug,p_name) returning id into sid;
 insert into barber_private.installations(shop_id,installation_id,secret,invite_hash,email) values(sid,p_installation,p_secret,p_invite_hash,lower(p_email));
 return sid;
end $$;
notify pgrst,'reload schema';
commit;
