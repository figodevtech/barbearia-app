begin;
alter table public.barber_appointments add column completed_at timestamptz;
alter table public.barber_appointments disable trigger validate_appointment;
update public.barber_appointments set completed_at=starts_at where status='completed';
alter table public.barber_appointments enable trigger validate_appointment;
create function barber_private.set_completed_at() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='scheduled' and new.status='completed' then new.completed_at:=now();end if;
 return new;
end $$;
create trigger set_completed_at before update of status on public.barber_appointments for each row execute function barber_private.set_completed_at();
create index on public.barber_appointments(shop_id,completed_at) where status='completed';
create index on public.barber_package_sales(shop_id,purchased_at);
create index on public.barber_expenses(shop_id,expense_date);
create function public.barber_finance_summary(p_shop uuid,p_month date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare first_date date:=date_trunc('month',p_month)::date;next_date date:=(date_trunc('month',p_month)+interval '1 month')::date;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 return jsonb_build_object(
 'service_revenue',coalesce((select sum(price_cents) from public.barber_appointments where shop_id=p_shop and status='completed' and payment_method<>'PACKAGE' and completed_at>=first_date::timestamp at time zone 'America/Fortaleza' and completed_at<next_date::timestamp at time zone 'America/Fortaleza'),0),
 'package_revenue',coalesce((select sum(price_cents) from public.barber_package_sales where shop_id=p_shop and purchased_at>=first_date::timestamp at time zone 'America/Fortaleza' and purchased_at<next_date::timestamp at time zone 'America/Fortaleza'),0),
 'expenses',coalesce((select sum(amount_cents) from public.barber_expenses where shop_id=p_shop and expense_date>=first_date and expense_date<next_date),0));
end $$;
revoke all on function public.barber_finance_summary(uuid,date) from public,anon;
grant execute on function public.barber_finance_summary(uuid,date) to authenticated;
revoke all on function barber_private.set_completed_at() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
