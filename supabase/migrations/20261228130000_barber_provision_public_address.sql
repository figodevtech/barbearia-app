begin;

create function public.barber_provision_with_address(p_slug text,p_name text,p_email text,p_installation uuid,p_secret text,p_invite_hash text,p_address text)
returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 if p_address is null or length(btrim(p_address)) not between 8 and 300 then
  raise exception 'Endereço de atendimento inválido' using errcode='22023';
 end if;
 sid:=public.barber_provision(p_slug,p_name,p_email,p_installation,p_secret,p_invite_hash);
 -- Tentativas de provisionamento não sobrescrevem o endereço editado pela equipe.
 update public.barbershops set address=btrim(p_address)
 where id=sid and nullif(btrim(address),'') is null
   and exists(select from barber_private.installations where shop_id=sid and claimed_at is null);
 return sid;
end $$;

revoke all on function public.barber_provision_with_address(text,text,text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.barber_provision_with_address(text,text,text,uuid,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
