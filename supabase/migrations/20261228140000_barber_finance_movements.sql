begin;

create function public.barber_finance_movements(p_shop uuid,p_month date,p_kind text,p_page integer)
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
    p_kind is null or p_kind not in ('all','in','out','service','package','expense','salary','commission') then
  raise exception 'Filtro financeiro inválido' using errcode='22023';
 end if;
 with movements as (
  select a.id,(a.completed_at at time zone 'America/Fortaleza')::date as day,'service'::text as kind,
    coalesce(nullif((select string_agg(line->>'name', ' + ' order by position) from jsonb_array_elements(a.service_lines) with ordinality s(line,position)),''),'Atendimento') as description,
    c.name as person,a.payment_method,a.price_cents as amount_cents
  from public.barber_appointments a
  join public.barber_customers c on c.shop_id=a.shop_id and c.id=a.customer_id
  where a.shop_id=p_shop and a.status='completed' and a.payment_method<>'PACKAGE' and a.completed_at>=first_at and a.completed_at<next_at
  union all
  select p.id,(p.purchased_at at time zone 'America/Fortaleza')::date,'package',p.name,c.name,p.payment_method,p.price_cents
  from public.barber_package_sales p
  join public.barber_customers c on c.shop_id=p.shop_id and c.id=p.customer_id
  where p.shop_id=p_shop and p.purchased_at>=first_at and p.purchased_at<next_at
  union all
  select e.id,e.expense_date,'expense',e.description,null,null,-e.amount_cents
  from public.barber_expenses e where e.shop_id=p_shop and e.expense_date>=first_day and e.expense_date<next_day
  union all
  select p.id,p.paid_on,p.kind,case p.kind when 'salary' then 'Pagamento de salário' else 'Pagamento de comissão' end,f.name,null,-p.amount_cents
  from barber_private.payroll_payments p
  join public.barber_staff f on f.shop_id=p.shop_id and f.id=p.staff_id
  where p.shop_id=p_shop and p.paid_on>=first_day and p.paid_on<next_day
 ), daily as (
  select day,coalesce(sum(amount_cents) filter(where amount_cents>0),0) as income,
    coalesce(-sum(amount_cents) filter(where amount_cents<0),0) as expense
  from movements group by day
 ), filtered as (
  select * from movements where p_kind='all' or p_kind=kind or
    (p_kind='in' and kind in ('service','package')) or (p_kind='out' and kind in ('expense','salary','commission'))
 ), page as (
  select * from filtered order by day desc,kind,id limit 25 offset ((p_page-1)*25)
 )
 select jsonb_build_object('total',(select count(*) from filtered),
   'rows',coalesce((select jsonb_agg(to_jsonb(page) order by day desc,kind,id) from page),'[]'::jsonb),
   'daily',coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily),'[]'::jsonb)) into result;
 return result;
end $$;

revoke all on function public.barber_finance_movements(uuid,date,text,integer) from public,anon;
grant execute on function public.barber_finance_movements(uuid,date,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;
