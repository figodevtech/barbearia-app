begin;
create table barber_private.staff_salary(
 shop_id uuid not null,staff_id uuid not null,salary_cents int not null default 0 check(salary_cents>=0),
 primary key(shop_id,staff_id),foreign key(shop_id,staff_id) references public.barber_staff(shop_id,id));
create table barber_private.staff_commissions(
 appointment_id uuid primary key references public.barber_appointments(id),shop_id uuid not null,staff_id uuid not null,
 commission_percent numeric not null check(commission_percent between 0 and 100),base_cents int not null check(base_cents>=0),
 commission_cents int not null check(commission_cents>=0),earned_at timestamptz not null default now(),
 foreign key(shop_id,staff_id) references public.barber_staff(shop_id,id));
create index on barber_private.staff_commissions(shop_id,earned_at,staff_id);
create table barber_private.payroll_payments(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null,staff_id uuid not null,
 reference_month date not null check(extract(day from reference_month)=1),paid_on date not null,
 amount_cents int not null check(amount_cents>0),kind text not null check(kind in ('salary','commission')),
 foreign key(shop_id,staff_id) references public.barber_staff(shop_id,id));
create index on barber_private.payroll_payments(shop_id,reference_month,staff_id);
create index on barber_private.payroll_payments(shop_id,paid_on);
create function public.barber_save_staff(p_shop uuid,p_staff uuid,p_name text,p_commission numeric,p_salary int,p_active boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 if p_staff is null then insert into public.barber_staff(shop_id,name,commission_percent,active) values(p_shop,p_name,p_commission,p_active) returning id into sid;
 else update public.barber_staff set name=p_name,commission_percent=p_commission,active=p_active where shop_id=p_shop and id=p_staff returning id into sid;end if;
 if sid is null then raise insufficient_privilege;end if;
 insert into barber_private.staff_salary values(p_shop,sid,p_salary) on conflict(shop_id,staff_id) do update set salary_cents=excluded.salary_cents;
 return sid;
end $$;
create function public.barber_staff_compensation(p_shop uuid) returns table(staff_id uuid,salary_cents int) language sql stable security definer set search_path='' as $$
 select f.id,coalesce(s.salary_cents,0) from public.barber_staff f left join barber_private.staff_salary s on s.shop_id=f.shop_id and s.staff_id=f.id
 where f.shop_id=p_shop and public.barber_can(p_shop,array['owner','manager'])
$$;
create function barber_private.record_commission() returns trigger language plpgsql security definer set search_path='' as $$
declare rate numeric; base int;
begin
 if new.status='completed' and old.status='scheduled' then
  select commission_percent into strict rate from public.barber_staff where shop_id=new.shop_id and id=new.staff_id;
  if new.payment_method='PACKAGE' then select coalesce(sum(allocated_cents),0)::int into base from barber_private.package_usage where appointment_id=new.id and shop_id=new.shop_id;
  else base:=new.price_cents;end if;
  insert into barber_private.staff_commissions(appointment_id,shop_id,staff_id,commission_percent,base_cents,commission_cents)
  values(new.id,new.shop_id,new.staff_id,rate,base,round(base*rate/100)::int);
 end if;
 return new;
end $$;
create trigger record_commission after update of status on public.barber_appointments for each row execute function barber_private.record_commission();
-- Commissions are captured at completion from this migration onwards.
create function public.barber_payroll_overview(p_shop uuid,p_month date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare first_date date:=date_trunc('month',p_month)::date;next_date date:=(date_trunc('month',p_month)+interval '1 month')::date; result jsonb;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 select jsonb_build_object('staff',coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'active',f.active,'rate',f.commission_percent,
 'salary_cents',case when f.active then coalesce(s.salary_cents,0) else 0 end,
 'commission_cents',coalesce(c.commission,0),'completed',coalesce(c.completed,0),
 'salary_paid',coalesce(p.salary_paid,0),'commission_paid',coalesce(p.commission_paid,0)) order by f.name),'[]'),
 'cash_paid',coalesce((select sum(amount_cents) from barber_private.payroll_payments where shop_id=p_shop and paid_on>=first_date and paid_on<next_date),0))
 into result from public.barber_staff f left join barber_private.staff_salary s on s.shop_id=f.shop_id and s.staff_id=f.id
 left join lateral(select sum(commission_cents) commission,count(*) completed from barber_private.staff_commissions where shop_id=f.shop_id and staff_id=f.id and earned_at>=first_date::timestamp at time zone 'America/Fortaleza' and earned_at<next_date::timestamp at time zone 'America/Fortaleza') c on true
 left join lateral(select sum(amount_cents) filter(where kind='salary') salary_paid,sum(amount_cents) filter(where kind='commission') commission_paid from barber_private.payroll_payments where shop_id=f.shop_id and staff_id=f.id and reference_month=first_date) p on true
 where f.shop_id=p_shop;
 return result;
end $$;
create function public.barber_record_payroll_payment(p_shop uuid,p_staff uuid,p_month date,p_paid date,p_kind text,p_amount int) returns uuid language plpgsql security definer set search_path='' as $$
declare payment uuid;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 if p_paid>(now() at time zone 'America/Fortaleza')::date then raise exception 'Future payment';end if;
 insert into barber_private.payroll_payments(shop_id,staff_id,reference_month,paid_on,kind,amount_cents)
 values(p_shop,p_staff,date_trunc('month',p_month)::date,p_paid,p_kind,p_amount) returning id into payment;
 return payment;
end $$;
revoke all on function public.barber_save_staff(uuid,uuid,text,numeric,int,boolean),public.barber_staff_compensation(uuid),public.barber_payroll_overview(uuid,date),public.barber_record_payroll_payment(uuid,uuid,date,date,text,int) from public,anon;
grant execute on function public.barber_save_staff(uuid,uuid,text,numeric,int,boolean),public.barber_staff_compensation(uuid),public.barber_payroll_overview(uuid,date),public.barber_record_payroll_payment(uuid,uuid,date,date,text,int) to authenticated;
revoke all on function barber_private.record_commission() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
