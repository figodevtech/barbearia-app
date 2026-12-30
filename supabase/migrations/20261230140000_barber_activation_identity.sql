begin;

create or replace function public.barber_connection(p_shop uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('installation',installation_id,'secret',secret,'claimed',claimed_at is not null)
 from barber_private.installations where shop_id=p_shop
$$;

create function public.barber_activation_email(p_hash text) returns text
language sql stable security definer set search_path='' as $$
 select email from barber_private.installations
 where invite_hash=p_hash and invite_expires>now() and claimed_at is null
$$;
revoke all on function public.barber_activation_email(text) from public,anon,authenticated;
grant execute on function public.barber_activation_email(text) to service_role;
notify pgrst,'reload schema';
commit;
