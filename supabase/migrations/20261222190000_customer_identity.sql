begin;
alter table public.barber_customers
 add column email_key text generated always as (nullif(lower(trim(email)),'')) stored,
 add column phone_key text generated always as (
 case when length(regexp_replace(coalesce(phone,''),'[^0-9]','','g'))<8 then null
 when length(regexp_replace(coalesce(phone,''),'[^0-9]','','g')) in (12,13) and left(regexp_replace(coalesce(phone,''),'[^0-9]','','g'),2)='55'
 then substring(regexp_replace(coalesce(phone,''),'[^0-9]','','g') from 3)
 else regexp_replace(coalesce(phone,''),'[^0-9]','','g') end
 ) stored;
create unique index barber_customers_email_unique on public.barber_customers(shop_id,email_key) where email_key is not null;
create unique index barber_customers_phone_unique on public.barber_customers(shop_id,phone_key) where phone_key is not null;
create function public.barber_link_customer_email(p_slug text) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid:=barber_private.public_shop(p_slug);uid uuid:=auth.uid();mail text;cid uuid;other uuid;
begin
 select lower(trim(email)) into mail from auth.users where id=uid and email_confirmed_at is not null;
 if sid is null or mail is null then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended(sid::text||uid::text,0));
 select customer_id into cid from barber_private.customer_accounts where shop_id=sid and user_id=uid;
 if cid is not null then return cid;end if;
 select id into cid from public.barber_customers where shop_id=sid and email_key=mail for update;
 if cid is null then return null;end if;
 select user_id into other from barber_private.customer_accounts where shop_id=sid and customer_id=cid;
 if other is not null and other<>uid then return null;end if;
 insert into barber_private.customer_accounts values(sid,uid,cid) on conflict(shop_id,user_id) do nothing;
 return cid;
end $$;
create or replace function public.barber_register_customer(p_slug text,p_name text,p_phone text) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid:=barber_private.public_shop(p_slug);uid uuid:=auth.uid();cid uuid;mail text;
begin
 select lower(trim(email)) into mail from auth.users where id=uid and email_confirmed_at is not null;
 if sid is null or mail is null or length(trim(p_name)) not between 2 and 100 or length(regexp_replace(coalesce(p_phone,''),'[^0-9]','','g')) not between 8 and 15 then raise insufficient_privilege;end if;
 cid:=public.barber_link_customer_email(p_slug);
 if cid is not null then return cid;end if;
 insert into public.barber_customers(shop_id,name,phone,email) values(sid,trim(p_name),p_phone,mail) on conflict do nothing returning id into cid;
 if cid is null then
  cid:=public.barber_link_customer_email(p_slug);
  if cid is null then raise exception using errcode='23505',message='Customer contact already registered';end if;
  return cid;
 end if;
 insert into barber_private.customer_accounts values(sid,uid,cid);
 return cid;
end $$;
revoke all on function public.barber_link_customer_email(text) from public,anon;
grant execute on function public.barber_link_customer_email(text) to authenticated;
notify pgrst,'reload schema';
commit;
