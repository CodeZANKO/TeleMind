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
