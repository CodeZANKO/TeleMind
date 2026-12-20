-- Extend the existing owner-scoped encrypted vault; no policies or grants change.
alter table public.telegram_vault drop constraint telegram_vault_slot_check,
 add constraint telegram_vault_slot_check check (
 slot in ('account','pending','preferences','access','bookmarks','activity','accounts','profiles')
 or slot ~ '^oauth:[a-f0-9]{64}$'
 or slot ~ '^access:[a-f0-9-]{36}$'
 or slot ~ '^ai-provider:(openrouter|groq|cerebras|gemini)$'
 or slot ~ '^acct:[a-f0-9-]{36}:(account|pending|preferences|access|bookmarks|activity|profiles|access:[a-f0-9-]{36}|oauth:[a-f0-9]{64}|ai-provider:(openrouter|groq|cerebras|gemini))$');
