begin;

-- Keep existing expense records and policies while recording manual cash receipts in the same ledger.
alter table public.barber_expenses
 add column entry_type text not null default 'expense' check (entry_type in ('expense','income')),
 add column category text check (category=trim(category) and length(category) between 2 and 80),
 add column payment_method text check (payment_method in ('PIX','CASH','CREDIT','DEBIT','TRANSFER','OTHER'));

grant update(category,payment_method) on public.barber_expenses to authenticated;


create or replace function public.barber_finance_movements(p_shop uuid,p_month date,p_kind text,p_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 first_day date:=date_trunc('month',p_month)::date;
 next_day date:=(first_day+interval '1 month')::date;
 first_at timestamptz:=first_day::timestamp at time zone 'America/Fortaleza';
 next_at timestamptz:=next_day::timestamp at time zone 'America/Fortaleza';
 result jsonb;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege; end if;
 if p_month is null or not isfinite(p_month) or p_page is null or p_page not between 1 and 100000 or
    p_kind is null or (p_kind not in ('all','in','out','service','package','income','expense','salary','commission') and
     (p_kind not like 'category:%' or length(p_kind) not between 11 and 89)) then
  raise exception 'Filtro financeiro inválido' using errcode='22023';
 end if;
 with movements as (
  select a.id,(a.completed_at at time zone 'America/Fortaleza')::date as day,'service'::text as kind,
    coalesce(nullif((select string_agg(line->>'name', ' + ' order by position) from jsonb_array_elements(a.service_lines) with ordinality s(line,position)),''),'Atendimento') as description,
    c.name as person,a.payment_method,a.price_cents as amount_cents,null::text as category
  from public.barber_appointments a
  join public.barber_customers c on c.shop_id=a.shop_id and c.id=a.customer_id
  where a.shop_id=p_shop and a.status='completed' and a.payment_method<>'PACKAGE' and a.completed_at>=first_at and a.completed_at<next_at
  union all
  select p.id,(p.purchased_at at time zone 'America/Fortaleza')::date,'package',p.name,c.name,p.payment_method,p.price_cents,null
  from public.barber_package_sales p
  join public.barber_customers c on c.shop_id=p.shop_id and c.id=p.customer_id
  where p.shop_id=p_shop and p.purchased_at>=first_at and p.purchased_at<next_at
  union all
  select e.id,e.expense_date,e.entry_type,e.description,null,e.payment_method,
   case when e.entry_type='income' then e.amount_cents else -e.amount_cents end,e.category
  from public.barber_expenses e where e.shop_id=p_shop and e.expense_date>=first_day and e.expense_date<next_day
  union all
  select p.id,p.paid_on,p.kind,case p.kind when 'salary' then 'Pagamento de salário' else 'Pagamento de comissão' end,f.name,null,-p.amount_cents,null
  from barber_private.payroll_payments p
  join public.barber_staff f on f.shop_id=p.shop_id and f.id=p.staff_id
  where p.shop_id=p_shop and p.paid_on>=first_day and p.paid_on<next_day
 ), daily as (
  select day,coalesce(sum(amount_cents) filter(where amount_cents>0),0) as income,
    coalesce(-sum(amount_cents) filter(where amount_cents<0),0) as expense
  from movements group by day
 ), category_totals as (
  select min(category) as category,kind,sum(abs(amount_cents)) as amount_cents
   from movements where category is not null group by lower(category),kind
 ), categories as (
  select min(category) as category from public.barber_expenses
   where shop_id=p_shop and category is not null group by lower(category)
   order by min(category) limit 200
 ), filtered as (
  select * from movements where p_kind='all' or p_kind=kind or
    (p_kind='in' and kind in ('service','package','income')) or (p_kind='out' and kind in ('expense','salary','commission'))
    or (p_kind like 'category:%' and lower(category)=lower(substr(p_kind,10)))
 ), page as (
  select * from filtered order by day desc,kind,id limit 25 offset ((p_page-1)*25)
 )
 select jsonb_build_object('total',(select count(*) from filtered),
   'rows',coalesce((select jsonb_agg(to_jsonb(page) order by day desc,kind,id) from page),'[]'::jsonb),
   'category_totals',coalesce((select jsonb_agg(to_jsonb(category_totals) order by amount_cents desc,category) from category_totals),'[]'::jsonb),
   'categories',coalesce((select jsonb_agg(category order by category) from categories),'[]'::jsonb),
   'daily',coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily),'[]'::jsonb)) into result;
 return result;
end $$;

create or replace function public.barber_finance_summary(p_shop uuid,p_month date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare first_date date:=date_trunc('month',p_month)::date;next_date date:=(date_trunc('month',p_month)+interval '1 month')::date;
begin
 if not public.barber_can(p_shop,array['owner','manager']) then raise insufficient_privilege;end if;
 return jsonb_build_object(
 'service_revenue',coalesce((select sum(price_cents) from public.barber_appointments where shop_id=p_shop and status='completed' and payment_method<>'PACKAGE' and completed_at>=first_date::timestamp at time zone 'America/Fortaleza' and completed_at<next_date::timestamp at time zone 'America/Fortaleza'),0),
 'package_revenue',coalesce((select sum(price_cents) from public.barber_package_sales where shop_id=p_shop and purchased_at>=first_date::timestamp at time zone 'America/Fortaleza' and purchased_at<next_date::timestamp at time zone 'America/Fortaleza'),0),
 'manual_revenue',coalesce((select sum(amount_cents) from public.barber_expenses where shop_id=p_shop and entry_type='income' and expense_date>=first_date and expense_date<next_date),0),
 'expenses',coalesce((select sum(amount_cents) from public.barber_expenses where shop_id=p_shop and entry_type='expense' and expense_date>=first_date and expense_date<next_date),0));
end $$;
notify pgrst,'reload schema';
commit;
