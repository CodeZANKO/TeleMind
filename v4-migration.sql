-- Apply only for upgrades from v3.1; fresh installs use schema.sql and functions below.
alter table public.telegram_vault drop constraint telegram_vault_slot_check, add constraint telegram_vault_slot_check check (slot in ('account','pending','preferences','access','bookmarks','activity') or slot ~ '^oauth:[a-f0-9]{64}$');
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
