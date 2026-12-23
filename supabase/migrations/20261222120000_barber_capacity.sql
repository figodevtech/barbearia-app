begin;
create function public.barber_capacity() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('database_bytes',pg_database_size(current_database()),'shops',coalesce(
 (select jsonb_agg(jsonb_build_object('slug',b.slug,'name',b.name,
 'members',(select count(*) from public.barber_members m where m.shop_id=b.id and m.active),
 'customers',(select count(*) from public.barber_customers c where c.shop_id=b.id),
 'appointments',(select count(*) from public.barber_appointments a where a.shop_id=b.id))) from public.barbershops b),'[]'::jsonb))
$$;
revoke all on function public.barber_capacity() from public,anon,authenticated;
grant execute on function public.barber_capacity() to service_role;
commit;
