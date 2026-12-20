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
