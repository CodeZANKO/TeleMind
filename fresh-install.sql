create table public.telegram_vault (
  user_id uuid not null references auth.users(id) on delete cascade,
  slot text not null check (slot in ('account','pending','preferences','access','bookmarks','activity','accounts','profiles') or slot ~ '^oauth:[a-f0-9]{64}$' or slot ~ '^access:[a-f0-9-]{36}$' or slot ~ '^ai-provider:(openrouter|groq|cerebras|gemini)$' or slot ~ '^acct:[a-f0-9-]{36}:(account|pending|preferences|access|bookmarks|activity|profiles|access:[a-f0-9-]{36}|oauth:[a-f0-9]{64}|ai-provider:(openrouter|groq|cerebras|gemini))$'),
  ciphertext text not null check (length(ciphertext) <= 24000),
  expires_at timestamptz not null,
  primary key(user_id, slot)
);
alter table public.telegram_vault enable row level security;
revoke all on public.telegram_vault from anon, public;
grant select, insert, update, delete on public.telegram_vault to authenticated;
create policy vault_select on public.telegram_vault for select to authenticated using ((select auth.uid()) = user_id);
create policy vault_insert on public.telegram_vault for insert to authenticated with check ((select auth.uid()) = user_id);
create policy vault_update on public.telegram_vault for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy vault_delete on public.telegram_vault for delete to authenticated using ((select auth.uid()) = user_id);
create or replace function public.delete_own_inbox_account(confirm_email text) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or confirm_email is null or lower(confirm_email) <> lower(coalesce(auth.jwt()->>'email','')) or confirm_email='' then raise exception 'Confirmation required'; end if;
 delete from auth.users where id=uid;
end; $$;
revoke all on function public.delete_own_inbox_account(text) from public, anon;
grant execute on function public.delete_own_inbox_account(text) to authenticated;
create or replace function public.inbox_admin_stats() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'inbox_admin','false') <> 'true' then raise exception 'Not authorized'; end if;
 return jsonb_build_object('users',(select count(*) from auth.users),'connected',(select count(*) from public.telegram_vault where slot='account' and expires_at>now()),'preferences',(select count(*) from public.telegram_vault where slot='preferences' and expires_at>now()));
end; $$;
revoke all on function public.inbox_admin_stats() from public, anon;
grant execute on function public.inbox_admin_stats() to authenticated;
create or replace function public.inbox_admin_stats() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'inbox_admin','false') <> 'true' then raise exception 'Not authorized'; end if;
 return jsonb_build_object('users',(select count(*) from auth.users),'connected',(select count(*) from public.telegram_vault where (slot='account' or slot ~ '^acct:[a-f0-9-]{36}:account$') and expires_at>now()),'preferences',(select count(*) from public.telegram_vault where (slot='preferences' or slot ~ '^acct:[a-f0-9-]{36}:preferences$') and expires_at>now()));
end; $$;
revoke all on function public.inbox_admin_stats() from public, anon;
grant execute on function public.inbox_admin_stats() to authenticated;
begin;
create table public.telemind_bots (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 telegram_id text not null unique check (telegram_id ~ '^[0-9]{1,20}$'),
 username text not null check (length(username)<=80),
 credential text not null check (length(credential)<=4000),
 hook_hash text not null check (hook_hash ~ '^[a-f0-9]{64}$'),
 settings text not null default '' check (length(settings)<=12000),
 mcp_nonce text not null default '' check (length(mcp_nonce)<=100),
 mcp_grant text not null default '' check (length(mcp_grant)<=100),
 created_at timestamptz not null default now()
);
create index telemind_bots_owner on public.telemind_bots(user_id);
create table public.telemind_bot_events (
 bot_id uuid not null references public.telemind_bots(id) on delete cascade,
 event_id text not null check (length(event_id)<=96),
 chat_id text not null check (chat_id ~ '^-?[0-9]{1,22}$'),
 ciphertext text not null check (length(ciphertext)<=12000),
 received_at timestamptz not null default now(),
 primary key(bot_id,event_id)
);
create index telemind_bot_events_recent on public.telemind_bot_events(bot_id,received_at desc);
alter table public.telemind_bots enable row level security;
alter table public.telemind_bot_events enable row level security;
revoke all on public.telemind_bots, public.telemind_bot_events from public, anon, authenticated;
grant select,insert,update,delete on public.telemind_bots, public.telemind_bot_events to authenticated;
create policy bot_owner on public.telemind_bots for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy bot_events_owner on public.telemind_bot_events for all to authenticated using (exists(select 1 from public.telemind_bots b where b.id=bot_id and b.user_id=(select auth.uid()))) with check (exists(select 1 from public.telemind_bots b where b.id=bot_id and b.user_id=(select auth.uid())));
create schema if not exists telemind_internal;
revoke all on schema telemind_internal from public;
grant usage on schema telemind_internal to anon;
-- Only a proof of possession of the per-bot 256-bit webhook secret permits a single bounded encrypted insert.
create function telemind_internal.bot_ingest(p_bot uuid,p_hash text,p_event text,p_chat text,p_cipher text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_hash !~ '^[a-f0-9]{64}$' or p_event !~ '^u:[0-9]{1,20}$' or p_chat !~ '^-?[0-9]{1,22}$' or length(p_cipher)>12000 then return false; end if;
 perform 1 from public.telemind_bots where id=p_bot and hook_hash=p_hash for update;
 if not found then return false; end if;
 insert into public.telemind_bot_events(bot_id,event_id,chat_id,ciphertext) values(p_bot,p_event,p_chat,p_cipher) on conflict do nothing;
 delete from public.telemind_bot_events where bot_id=p_bot and (received_at<now()-interval '30 days' or event_id in (select event_id from public.telemind_bot_events where bot_id=p_bot order by received_at desc,event_id desc offset 150));
 return true;
end $$;
revoke all on function telemind_internal.bot_ingest(uuid,text,text,text,text) from public,authenticated,anon;
grant execute on function telemind_internal.bot_ingest(uuid,text,text,text,text) to anon;
create function public.telemind_bot_ingest(p_bot uuid,p_hash text,p_event text,p_chat text,p_cipher text) returns boolean
language sql security invoker set search_path='' as $$ select telemind_internal.bot_ingest(p_bot,p_hash,p_event,p_chat,p_cipher) $$;
revoke all on function public.telemind_bot_ingest(uuid,text,text,text,text) from public,authenticated,anon;
grant execute on function public.telemind_bot_ingest(uuid,text,text,text,text) to anon;
commit;
begin;
alter table public.telemind_bots drop constraint telemind_bots_telegram_id_key;
alter table public.telemind_bots add constraint telemind_bots_owner_telegram_unique unique(user_id,telegram_id);
create function telemind_internal.limit_bots() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,0));
 if (select count(*) from public.telemind_bots where user_id=new.user_id)>=3 then raise exception 'Maximum three bots per account'; end if;
 return new;
end $$;
revoke all on function telemind_internal.limit_bots() from public,anon,authenticated;
create trigger telemind_bot_quota before insert on public.telemind_bots for each row execute function telemind_internal.limit_bots();
create function telemind_internal.limit_bot_events() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 delete from public.telemind_bot_events where bot_id=new.bot_id and (received_at<now()-interval '30 days' or event_id in (select event_id from public.telemind_bot_events where bot_id=new.bot_id order by received_at desc,event_id desc offset 150));
 return new;
end $$;
revoke all on function telemind_internal.limit_bot_events() from public,anon,authenticated;
create trigger telemind_bot_event_quota after insert on public.telemind_bot_events for each row execute function telemind_internal.limit_bot_events();
commit;
