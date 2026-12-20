alter table public.telegram_vault drop constraint telegram_vault_slot_check, add constraint telegram_vault_slot_check check (slot in ('account','pending','preferences','access','bookmarks','activity','accounts','profiles') or slot ~ '^oauth:[a-f0-9]{64}$' or slot ~ '^access:[a-f0-9-]{36}$' or slot ~ '^acct:[a-f0-9-]{36}:(account|pending|preferences|access|bookmarks|activity|profiles|access:[a-f0-9-]{36}|oauth:[a-f0-9]{64})$');
create or replace function public.inbox_admin_stats() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'inbox_admin','false') <> 'true' then raise exception 'Not authorized'; end if;
 return jsonb_build_object('users',(select count(*) from auth.users),'connected',(select count(*) from public.telegram_vault where (slot='account' or slot ~ '^acct:[a-f0-9-]{36}:account$') and expires_at>now()),'preferences',(select count(*) from public.telegram_vault where (slot='preferences' or slot ~ '^acct:[a-f0-9-]{36}:preferences$') and expires_at>now()));
end; $$;
revoke all on function public.inbox_admin_stats() from public, anon;
grant execute on function public.inbox_admin_stats() to authenticated;
