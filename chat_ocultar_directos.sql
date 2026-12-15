-- Directos: quitar de la lista propia sin borrar la conversación ni sus mensajes.
begin;
set local lock_timeout='5s';
do $gate$ begin
 if md5(pg_get_functiondef('public.bp_chat_inbox()'::regprocedure)) <> '2ed566cb9b3646ec95b71592097a07da' then
  raise exception 'La definición del chat cambió';
 end if;
end $gate$;
create table public.bp_chat_conversation_hides(
 conversation_id uuid not null references public.bp_chat_conversations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 hidden_at timestamptz not null,
 primary key(conversation_id,user_id)
);
alter table public.bp_chat_conversation_hides enable row level security;
revoke all on public.bp_chat_conversation_hides from public,anon,authenticated;
grant select on public.bp_chat_conversation_hides to authenticated;
create policy bp_chat_hides_own on public.bp_chat_conversation_hides for select to authenticated
 using (user_id=(select auth.uid()) and (select public.bp_chat_available()));
create function public.bp_chat_hide_conversation(p_conversation uuid)
returns void language plpgsql security definer set search_path='' as $hide$
declare caller uuid:=auth.uid();
begin
 if caller is null or not public.bp_chat_available() or not exists(
  select 1 from public.bp_chat_conversations c where c.id=p_conversation and caller in(c.member_a,c.member_b)
 ) then raise exception 'Directo no disponible' using errcode='42501'; end if;
 insert into public.bp_chat_conversation_hides values(p_conversation,caller,clock_timestamp())
 on conflict(conversation_id,user_id) do update set hidden_at=excluded.hidden_at;
end $hide$;
revoke all on function public.bp_chat_hide_conversation(uuid) from public,anon,authenticated;
grant execute on function public.bp_chat_hide_conversation(uuid) to authenticated;
do $inbox$ declare d text:=pg_get_functiondef('public.bp_chat_inbox()'::regprocedure); begin
 execute replace(d,'  order by coalesce(last.created_at,c.created_at) desc,c.id desc',
 '  where not exists (
    select 1 from public.bp_chat_conversation_hides h
    where h.conversation_id=c.id and h.user_id=(select auth.uid())
      and not exists (select 1 from public.bp_chat_direct m
        where m.conversation_id=c.id and m.author_id<>(select auth.uid()) and m.created_at>h.hidden_at)
  )
  order by coalesce(last.created_at,c.created_at) desc,c.id desc');
end $inbox$;
commit;
