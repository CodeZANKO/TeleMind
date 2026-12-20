# Security policy

TeleMind 9.0 is beta software, not an audited production service. Test with consenting accounts and synthetic data. For sensitive messages, prefer self-hosting with a trusted operator.

## Report a vulnerability

Use GitHub's private vulnerability reporting if enabled, or contact the repository owner privately. Do not publish exploit details, real Telegram sessions, bot tokens, OAuth codes, chat messages, or database secrets in a public issue. Include a minimal reproducible case using fake data and the affected version.

## Operator checklist

- Use a dedicated Supabase project, tested RLS, verified email authentication, SMTP and appropriate abuse controls.
- Protect Worker secrets and do not use a service-role key in the app.
- Rate-limit and monitor production traffic, review quotas, and enforce clear retention/deletion policies.
- Keep dependencies updated and verify database backups and revocation procedures.
- Validate live OAuth, QR login, and webhook delivery with your own test accounts before inviting users.
- Scope access to chats the user is authorized to share; never use TeleMind to access someone else's account without permission.

MCP is read-only; MTProto sessions themselves permit broader actions. The operator holds the server-side vault key and can technically decrypt stored sessions and tokens. Expiration does not automatically purge encrypted rows. AI providers receive reviewed text only with explicit user consent; do not send sensitive third-party data without authorization.
