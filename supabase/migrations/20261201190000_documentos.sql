create schema if not exists credicarros_privado;
revoke all on schema credicarros_privado from public, anon, authenticated;
create table credicarros_privado.pedidos (
  nome text primary key,
  criado timestamptz not null default now(),
  tamanho integer not null
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('credicarros-pedidos','credicarros-pedidos',false,27262976,array['application/pdf','application/zip']);

create function public.credicarros_reservar(bytes integer, formato text)
returns text language plpgsql security definer set search_path = '' as $$
declare nome text;
begin
  if bytes is null or bytes not between 1 and 27262976 or formato is null or formato not in ('pdf','zip') then
    raise exception 'Pedido inválido';
  end if;
  perform pg_advisory_xact_lock(74938132);
  if (select count(*) from credicarros_privado.pedidos where criado > now()-interval '1 hour') >= 60
     or (select coalesce(sum(tamanho),0) from credicarros_privado.pedidos) + bytes > 805306368 then
    raise exception 'Limite temporário atingido';
  end if;
  nome := gen_random_uuid()::text || '.' || formato;
  insert into credicarros_privado.pedidos(nome,tamanho) values(nome,bytes);
  return nome;
end $$;

create function public.credicarros_admite(nome_objeto text, tamanho_objeto bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from credicarros_privado.pedidos where nome=nome_objeto
    and tamanho=tamanho_objeto and criado > now()-interval '10 minutes')
$$;
revoke all on function public.credicarros_reservar(integer,text), public.credicarros_admite(text,bigint) from public;
grant execute on function public.credicarros_reservar(integer,text), public.credicarros_admite(text,bigint) to anon,authenticated;
create policy credicarros_submeter on storage.objects for insert to anon,authenticated
with check (bucket_id='credicarros-pedidos' and public.credicarros_admite(name,(metadata->>'size')::bigint));

create table credicarros_privado.consultor(uid uuid primary key);
insert into credicarros_privado.consultor select id from auth.users
where lower(email)='c.vasconcelos1969@gmail.com' and email_confirmed_at is not null;
create function public.credicarros_consultor() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from credicarros_privado.consultor where uid=(select auth.uid()))
$$;
revoke all on function public.credicarros_consultor() from public;
grant execute on function public.credicarros_consultor() to authenticated;
create policy credicarros_ler on storage.objects for select to authenticated
using (bucket_id='credicarros-pedidos' and (select public.credicarros_consultor()) and created_at > now()-interval '7 days');

select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'credicarros_cron');
create function public.credicarros_expirados(segredo text) returns table(nome text)
language plpgsql security definer set search_path='' as $$
begin
  if segredo is null or not exists(select 1 from vault.decrypted_secrets where name='credicarros_cron' and decrypted_secret=segredo) then
    raise exception 'Acesso recusado';
  end if;
  delete from credicarros_privado.pedidos p where p.criado < now()-interval '15 minutes'
    and not exists(select 1 from storage.objects o where o.bucket_id='credicarros-pedidos' and o.name=p.nome);
  return query select o.name from storage.objects o where o.bucket_id='credicarros-pedidos'
    and o.created_at <= now()-interval '7 days' order by o.created_at limit 100;
end $$;
revoke all on function public.credicarros_expirados(text) from public,anon,authenticated;
grant execute on function public.credicarros_expirados(text) to service_role;
select cron.schedule('credicarros-expirar','* * * * *',$job$
select net.http_post(
 url:='https://ciyycnjxteqpphgbkneg.supabase.co/functions/v1/credicarros-expirar',
 headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='credicarros_cron')),
 body:='{}'::jsonb)
 where exists(select 1 from credicarros_privado.pedidos p where p.criado < now()-interval '15 minutes' and not exists(select 1 from storage.objects o where o.bucket_id='credicarros-pedidos' and o.name=p.nome))
 or exists(select 1 from storage.objects where bucket_id='credicarros-pedidos' and created_at<=now()-interval '7 days');
$job$);
