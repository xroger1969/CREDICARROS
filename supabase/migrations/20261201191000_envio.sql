alter policy credicarros_submeter on storage.objects with check (false);
revoke execute on function public.credicarros_reservar(integer,text) from anon, authenticated;
grant execute on function public.credicarros_reservar(integer,text) to service_role;
