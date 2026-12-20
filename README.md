# TeleMind

**Your Telegram conversations, bots and AI — one private workspace.**

TeleMind is an independent, self-hostable Telegram workspace that connects personal accounts and bots with AI assistants through the Model Context Protocol (MCP). Built on Cloudflare Workers and Supabase, it brings messages, search, collections, bot management and granular permissions together in a responsive Liquid Glass interface.

> **Version 9.0 · MCP Pro · Public beta** — experimental software, not an official Telegram or OpenAI product. Use a dedicated test account or your own deployment for sensitive conversations.

[Try the hosted beta](https://telegram-inbox-public.cloudpost-7n8k.workers.dev/) · [Features](#features) · [Self-host](#self-host) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

## Why TeleMind?

- **Students:** find course announcements and deadlines, locate PDFs, organize study groups and request summaries of authorized chats.
- **Individuals:** browse private chats, groups and channels from a single workspace, create collections and search across conversations.
- **Bot maintainers:** manage Telegram bots, review recent webhook updates, prepare replies, configure commands and inspect scoped analytics.
- **AI users:** selectively share Telegram context with compatible MCP clients. ChatGPT OAuth integration is implemented; live end-to-end compatibility is still being tested.

## Features

| Workspace | What is included |
| --- | --- |
| Personal inbox | MTProto QR login; private chats, groups, channels; message and media search; bookmarks, favorites, custom collections and multi-account workspaces |
| Bot Studio | Multiple bots, encrypted credentials and webhook event payloads, authenticated webhooks, message actions, commands, inline keyboards, AI reply drafts and recent activity |
| MCP Pro | 18 personal read-only tools, 5 bot read-only tools, named permission profiles, per-chat and per-tool scopes, short-lived OAuth/PKCE access, revocation and permission simulation |
| AI Center | User-supplied provider API keys, reviewed text and explicit consent; Workers AI disabled by default |
| Workspace UX | Responsive light/dark glass design, independent settings and tool pages, exports, notes and calendar file creation |

TeleMind does not automatically send messages. Website write actions are opt-in and individually confirmed. MCP never exposes write actions.

## Try TeleMind

1. Open the [hosted beta](https://telegram-inbox-public.cloudpost-7n8k.workers.dev/) and choose **Explore demo** to see fictional sample conversations without an account.
2. For real access, create a verified email account. Use your own Telegram API credentials from [my.telegram.org](https://my.telegram.org/) and approve the QR in your official Telegram app.
3. Select only your own account and conversations you are authorized to access. For bots, create your own bot via BotFather and connect it in Bot Studio; duplicate/existing webhooks are not overwritten silently.
4. Open **MCP Pro**, select the specific chats and tools, save permissions and authorize the AI client.

**Privacy note:** connecting a personal Telegram account creates a broadly capable MTProto session on the server. The session is encrypted at rest, but the hosting operator holds the encryption key and can technically access it. MCP read-only permissions restrict TeleMind's MCP interface, not the underlying Telegram session. Do not connect sensitive conversations to an operator you do not trust.

## MCP integration

Use these endpoints for the hosted beta. Substitute your own deployment origin when self-hosting.

| Endpoint | Purpose |
| --- | --- |
| `/mcp` | Personal accounts — scoped conversation access |
| `/bot-mcp` | Bot Studio — scoped access to one authorized bot |
| `/health` | Minimal service health and version |

### ChatGPT setup

In a ChatGPT account/workspace that permits custom MCP plugins, add the HTTPS MCP endpoint with OAuth. Use the explicit chat and tool permission editor before authorizing; reconnect when the grant expires. See the [official integration guide](https://developers.openai.com/plugins/deploy/connect-chatgpt). Older grants keep their existing tools until you save a new policy and authorize again.

Personal tools include conversation listing and reading, latest/unread samples, date/sender/media/document filters, exact message and reply context, bookmarks, collections, bounded multi-chat search, recent statistics and reply-drafting context. Research `search` and `fetch` are available when enabled. Search covers at most three authorized recent dialogs; research URLs link to the workspace rather than exact message permalinks.

Bot tools list, read and search selected chats, count retained events, and return the selected bot identity (the last two require explicit opt-in). Third-party OAuth callbacks for Claude, Cursor, VS Code and n8n are not enabled.

Try prompts like:

- “Summarize the latest announcements in my authorized study group. Include dates and message IDs.”
- “Find recent PDF messages in my selected channel.”
- “Draft a reply based on recent conversation context. Do not send anything.”

## Architecture

```mermaid
flowchart LR
    U[Web browser] --> W[Cloudflare Worker]
    A[Authorized AI client] -->|OAuth / MCP| W
    W -->|MTProto| T[Telegram personal accounts]
    W -->|Bot API / webhooks| B[Telegram bots]
    W -->|Auth + encrypted records| S[Supabase]
    W -. review + consent .-> P[Optional AI provider]
```

The Worker implements HTTP APIs, authentication, permission enforcement, MCP and Telegram transport. Supabase stores owner-scoped encrypted records with RLS; secrets stay in Worker bindings. No service-role database key is required by the application.

## Self-host

### Requirements

- Node.js 22+ and npm
- A Cloudflare Workers account
- A dedicated Supabase project
- Your own Telegram API ID/hash, or a bot token
- An email delivery setup for verified sign-ups (configure SMTP before inviting public users)

### 1. Build and test

```sh
git clone https://github.com/CodeZANKO/TeleMind.git
cd TeleMind
npm ci
npm test
```

The build creates `frontend.bundle.txt` and `out.mjs`. Both are generated, not committed. The main test command runs mocked API, bot, permissions and page-navigation suites. The optional browser test requires Playwright and a working Chromium installation; it is not part of the default CI suite.

### 2. Set up Supabase

For a **fresh dedicated project**, review and run [fresh-install.sql](fresh-install.sql) once in the SQL Editor. It creates the current vault, account functions, bot tables, owner-scoped RLS policies and bot quota triggers. For an existing TeleMind deployment, back up the database and follow the version-specific migrations in [CHANGELOG.md](CHANGELOG.md) instead; do not rerun the fresh schema. Enable verified email authentication, configure Site URL to your exact HTTPS Worker origin, and restrict redirects to the intended origin. Configure SMTP and review authentication rate limits before opening registration.

### 3. Set up Cloudflare Worker

Use module Worker mode with `nodejs_compat`. Build `out.mjs` and deploy it via Wrangler or your Worker deployment workflow. Keep credentials out of the repository and client-side code.

| Binding | Value |
| --- | --- |
| `SUPABASE_URL` | Your own Supabase project URL |
| `SUPABASE_KEY` | Publishable / anon key, not service-role |
| `VAULT_KEY` | Secret: random 32 bytes encoded as base64url |
| `LIMITER` | Workers rate-limit binding, recommended 30 requests/minute per endpoint and IP |
| `AI_ENABLED` | `false` (keep disabled unless budget confirmed) |
| `GOOGLE_ENABLED` | `false` unless Google OAuth is configured |

Generate the vault key locally, retain it securely, and enter it as a Worker secret. Changing or losing this key makes stored ciphertext unreadable. Use a separate key for every deployment.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Copy `wrangler.example.jsonc` to `wrangler.jsonc`, edit the Worker name and project URL, and configure both secrets via Wrangler:

```sh
npx wrangler login
npx wrangler secret put SUPABASE_KEY
npx wrangler secret put VAULT_KEY
npm run build
npx wrangler deploy
```

Validate `/health`, signup email delivery, QR login with a consenting tester, bot webhook delivery and the full MCP OAuth flow before public use. Configure your Supabase Site URL and allowed redirect after the Worker URL is available. Free-tier quotas vary by provider; no claim of unlimited free hosting is made. Check current [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Supabase pricing](https://supabase.com/pricing) before opening a service.

## Security and privacy

- Short-lived MCP grants (up to 30 minutes), explicit permission profiles and revocation.
- AES-GCM encrypted personal sessions and bot credentials; owner-scoped database policies.
- Website message actions require confirmation; MCP is read-only.
- Telegram messages are untrusted content and may contain prompt injection. Review AI results and never grant unnecessary scopes.
- Disconnect and revoke the Telegram device in Telegram **Settings → Devices** when done. For bots, remove webhooks and revoke tokens through BotFather if appropriate.
- Expiration prevents use but is not automatic physical deletion of ciphertext. Operators should implement retention and deletion review.

Read [SECURITY.md](SECURITY.md) for limitations and responsible disclosure. **Do not publish passwords, bot tokens, Telegram sessions, vault keys, private messages or production environment exports in issues or pull requests.**

## Release status and roadmap

The deployed 9.0 build and anonymous denial of both MCP endpoints were verified; automated mocked regression suites passed. Live end-to-end sign-in, Telegram requests, ChatGPT OAuth, mobile layouts and production-scale security/abuse controls need further review. The hosted beta may be unavailable or quota-limited.

Planned improvements: stronger connection compatibility, automated retention, more robust production rate limits, live integration tests, richer message links, and optional manual-approved workflows. No automatic bulk export, background message surveillance, or unrestricted MCP writes are planned.

## Contributing

Contributions are welcome. Start with a focused issue or pull request using synthetic test data. Run `npm test` before submitting. Please do not post real credentials or chat content. See [CONTRIBUTING.md](CONTRIBUTING.md).

TeleMind is independent of Telegram, Cloudflare, Supabase and OpenAI.

## License

TeleMind's original code and documentation are available under the [MIT License](LICENSE). Third-party dependencies remain subject to their respective licenses.
