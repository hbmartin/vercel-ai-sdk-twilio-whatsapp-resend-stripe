# Architecture

Modular monolith with vertical slices. See [AGENTS.md](./AGENTS.md) for architecture principles, coding conventions, and contribution guidelines.

## Security

- Browser security baseline: [docs/security/browser-security.md](./docs/security/browser-security.md)
- HTTP transport assumptions: [docs/security/http-transport-assumptions.md](./docs/security/http-transport-assumptions.md)
- Cryptography inventory and policy: [docs/security/cryptography-inventory.md](./docs/security/cryptography-inventory.md)
- Risk acceptance register: [docs/security/risk-acceptance.md](./docs/security/risk-acceptance.md)
- Component security (SBOM, isolation, remediation SLA): [docs/security/component-security.md](./docs/security/component-security.md)

## Prerequisites

- Node.js 24+
- pnpm 10.26.0+ (`corepack enable && corepack prepare pnpm@10.26.0 --activate`)
- PostgreSQL 15+
- Upstash Redis instance (for rate limiting)

## Quick Start

```bash
git clone <repository-url>
cd example-vercel-ai-twilio-whatsapp-resend-stripe
pnpm install
cp .env.example .env.local
# Edit .env.local with your values (see Environment Variables below)
pnpm db:migrate
pnpm dev
```

## Database

```bash
pnpm db:migrate     # Run migrations
pnpm db:generate    # Generate migration from schema changes
pnpm db:studio      # Open Drizzle Studio
pnpm db:push        # Push schema directly (development only)
```

## Environment Variables

### Core (required)

| Variable | Description |
|----------|-------------|
| `AUTH_SECRET` | Random 32-byte secret for NextAuth/JWT signing (`openssl rand -base64 32`) |
| `CSRF_HMAC_KEY` | Random 32-byte secret for CSRF token HMAC signing (`openssl rand -base64 32`) |
| `TOTP_ENCRYPTION_KEY` | Random 32-byte secret for encrypting TOTP secrets at rest (`openssl rand -base64 32`) |
| `TOTP_ENCRYPTION_KEY_VERSION` | Optional key version label embedded in encrypted TOTP payloads (default: `v1`) |
| `POSTGRES_URL` | PostgreSQL connection string |
| `KV_REST_API_URL` | Upstash Redis REST URL |
| `KV_REST_API_TOKEN` | Upstash Redis REST token |
| `CRON_SECRET` | Secret for authenticating cron job requests |

### AI Providers (at least one required)

| Variable | Description |
|----------|-------------|
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway key (covers both providers; auto-configured on Vercel) |
| `OPENAI_API_KEY` | OpenAI API key (direct, used if gateway not set) |
| `ANTHROPIC_API_KEY` | Anthropic API key (direct, used if gateway not set) |
| `EDGE_CONFIG` | Vercel Edge Config connection string (optional, for system prompts) |
| `AVATAR_NAME` | Display name for the AI concierge in onboarding prompts and invite emails (optional, default: `Agent`) |
| `WHATSAPP_CHAT_MODEL` | Language model key for the WhatsApp AI responder (see [Configuring AI Models](#configuring-ai-models)) |

### Twilio / WhatsApp

| Variable | Description |
|----------|-------------|
| `TWILIO_ACCOUNT_SID` | Account SID from [Twilio Console](https://console.twilio.com/) |
| `TWILIO_AUTH_TOKEN` | Auth token for webhook signature validation |
| `TWILIO_WHATSAPP_WEBHOOK_URL` | Public webhook URL (e.g. `https://your-domain.com/api/whatsapp`). Auto-derived on Vercel if unset. |
| `TWILIO_MESSAGING_SERVICE_SID` | **(Recommended)** Messaging Service SID for smart routing |
| `TWILIO_WHATSAPP_FROM` | Direct sender number in E.164 (fallback if no Messaging Service) |
| `TWILIO_WHATSAPP_STATUS_CALLBACK_URL` | Status callback URL (defaults to `<webhook-url>/status`) |
| `TWILIO_CONVERSATIONS_AGENT_IDENTITY` | Agent identity for typing indicators (optional) |
| `TWILIO_WHATSAPP_BUTTONS_CONTENT_SID` | Content template SID for quick reply buttons (optional) |
| `WHATSAPP_QR_CODE_URL` | Pre-generated WhatsApp QR code URL (required) |
| `DEMO_PHONE_NUMBERS` | Comma-separated E.164 phone numbers that should run in demo mode (optional) |

### Stripe / Memberships

| Variable | Description |
|----------|-------------|
| `STRIPE_SECRET_KEY` | Secret key (`sk_test_` or `sk_live_`) |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret (`whsec_`) |
| `STRIPE_PUBLISHABLE_KEY` | Publishable key for checkout UI (`pk_test_` or `pk_live_`) |
| `STRIPE_PRICE_ID_STANDARD` | Price ID for standard membership tier |
| `STRIPE_PRICE_ID_PREMIUM` | Price ID for premium membership tier |
| `MEMBERSHIP_TRIAL_DAYS` | Free trial period (default: 30) |
| `MEMBERSHIP_INVITE_EXPIRY_DAYS` | Invite link expiration in days (default: 7) |
| `STRIPE_CHECKOUT_SESSION_EXPIRY_HOURS` | Checkout session expiry in hours (default: 24, max: 24) |
| `SEND_CHECKOUT_RECEIPT` | Send welcome email after successful checkout (`true`/`false`, default: `false`) |

### Email (Resend)

| Variable | Description |
|----------|-------------|
| `RESEND_API_KEY` | Resend API key |
| `RESEND_EMAIL_FROM` | Sender email address (e.g. `noreply@yourdomain.com`) |
| `RESEND_WEBHOOK_SECRET` | Endpoint signing secret for email status webhooks |
| `BRAND_IMAGE_URL` | Brand logo URL for email templates (optional) |

### External Users (Attio)

| Variable | Description |
|----------|-------------|
| `ATTIO_API_KEY` | Attio API key (enables Attio-backed user authority) |
| `ATTIO_EVENTS_OBJECT_ID` | Attio object ID used for SDK-based events listing |
| `ATTIO_LIST_ID` | Attio list ID for list-backed authority features |
| `ATTIO_INVITE_STATUS_ID` | Status ID to set after invite email succeeds |

### Notifications (Pushover)

| Variable | Description |
|----------|-------------|
| `PUSHOVER_API_TOKEN` | Pushover API token for admin notifications |
| `PUSHOVER_USER_KEY` | Pushover user/group key |

### Branding & Client

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_BRAND_NAME` | Brand name displayed throughout the app |
| `NEXT_PUBLIC_BRAND_HOMEPAGE_URL` | Brand homepage URL for emails, QR codes, and client pages |

### Observability (optional)

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_OTEL_ENABLED` | `true`/`false` to enable browser telemetry |
| `NEXT_PUBLIC_OTEL_SAMPLE_RATE` | Browser trace sampling ratio `0`-`1` |
| `OTEL_SECONDARY_EXPORTER_ENDPOINT` | Optional secondary OTLP traces endpoint for server-side dual export |
| `OTEL_SECONDARY_EXPORTER_HEADERS` | Optional comma-delimited secondary OTLP headers (`key=value,key2=value2`) |
| `SENTRY_AUTH_TOKEN` | Sentry auth token for source map uploads in CI |

Server-side AI traces use AI SDK telemetry with:
- `functionId`: `generate-whatsapp-response`
- metadata keys: `channel`, `flow`, `requestId`, `chatId`, `messageSid`, `waId`, `userKind`, `userStatus`

### Development / CI

| Variable | Description |
|----------|-------------|
| `SKIP_ENV_VALIDATION` | Set to `true` to bypass env validation (tests/CI only) |

## Configuring AI Models

The WhatsApp AI responder selects its language model via the `WHATSAPP_CHAT_MODEL` env var. The value must be one of the keys registered in `modules/ai/config/providers.ts` — not a raw provider model ID.

### Available models

| Key | Underlying model | Notes |
|-----|-----------------|-------|
| `chat-model` | `gpt-5-mini` (OpenAI) | Default |
| `chat-model-reasoning` | `claude-haiku-4-5` (Anthropic) | Extended thinking enabled |

```bash
# .env.local
WHATSAPP_CHAT_MODEL=chat-model-reasoning
```

If the variable is unset, `chat-model` is used.

### Adding a new model

1. **Register the key** in `modules/ai/config/model-keys.ts`:

```typescript
export const PROVIDER_MY_MODEL_KEY = "chat-model-my-model" as const;

export const PROVIDER_LANGUAGE_MODEL_KEYS = [
  PROVIDER_CHAT_MODEL_KEY,
  PROVIDER_REASONING_MODEL_KEY,
  PROVIDER_MY_MODEL_KEY,   // add here
] as const;
```

2. **Add the model** to `LanguageModels` and `createProductionModels()` in `modules/ai/config/providers.ts`:

```typescript
export interface LanguageModels {
  chatModel: LanguageModelV3;
  reasoningModel: LanguageModelV3;
  myModel: LanguageModelV3;   // add here
}

function createProductionModels(): LanguageModels {
  return {
    // ... existing models ...
    myModel: openai.languageModel("gpt-4o-mini"),
  };
}
```

3. **Register it** in `createAiProvider`:

```typescript
export function createAiProvider(models: LanguageModels) {
  return customProvider({
    languageModels: {
      [DEFAULT_CHAT_MODEL]: models.chatModel,
      [DEFAULT_REASONING_MODEL]: models.reasoningModel,
      [PROVIDER_MY_MODEL_KEY]: models.myModel,   // add here
    },
  });
}
```

The new key is now valid for `WHATSAPP_CHAT_MODEL` and the Zod env schema will accept it automatically.

## External Service Setup

### Twilio

1. Create a [Messaging Service](https://console.twilio.com/us1/develop/sms/services) and add your WhatsApp sender
2. Set the webhook URL to `https://your-domain.com/api/whatsapp` (HTTP POST)
3. Optionally configure [typing indicators](https://www.twilio.com/docs/conversations) and [content templates](https://console.twilio.com/us1/develop/sms/content-template-builder)
4. Optionally enable the [Debugger webhook](https://console.twilio.com/us1/monitor/logs/debugger/errors) pointing to `https://your-domain.com/api/twilio/debugger` for error monitoring

### Stripe

1. Create products and recurring prices in the [Stripe Dashboard](https://dashboard.stripe.com/products)
2. Copy price IDs to `STRIPE_PRICE_ID_STANDARD` / `STRIPE_PRICE_ID_PREMIUM`
3. Create a [webhook endpoint](https://dashboard.stripe.com/webhooks) at `https://your-domain.com/api/webhooks/stripe` listening to: `checkout.session.completed`, `checkout.session.expired`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.trial_will_end`, `invoice.paid`, `invoice.payment_failed`
4. Copy the signing secret to `STRIPE_WEBHOOK_SECRET`

For local development, use the [Stripe CLI](https://stripe.com/docs/stripe-cli):

```bash
stripe login
stripe listen --forward-to localhost:3000/api/webhooks/stripe
# Use the printed whsec_ secret as STRIPE_WEBHOOK_SECRET
```

### Resend

1. Create an account at [resend.com](https://resend.com) and verify your sending domain
2. Set `RESEND_API_KEY` and `RESEND_EMAIL_FROM`
3. Create a [webhook endpoint](https://resend.com/docs/dashboard/webhooks/introduction) at `https://your-domain.com/api/webhooks/resend` and set `RESEND_WEBHOOK_SECRET`

### User Provisioning

The WhatsApp webhook rejects messages from unregistered phone numbers. Add users before they can interact:

```sql
INSERT INTO users (id, email, phone)
VALUES (gen_random_uuid(), 'user@example.com', '+15551234567');
```

Phone numbers must be in E.164 format without the `whatsapp:` prefix.

### Demo Mode

You can force selected inbound WhatsApp numbers into demo mode by setting `DEMO_PHONE_NUMBERS` in `.env.local`.

```bash
DEMO_PHONE_NUMBERS=+14155551234,+14155555678
```

Behavior:

- Numbers must be in E.164 format (for example, `+14155551234`).
- Values are comma-separated; surrounding whitespace is ignored.
- Invalid phone numbers are skipped.
- Matching numbers use the demo system prompt and disable tool calls.

## Bulk WhatsApp Template Upload

Use the bulk uploader to create WhatsApp text templates from JSON or CSV files.

```bash
pnpm whatsapp:templates:bulk-upload --input ./path/to/templates.json
```

### CLI options

- `--input <path>`: Required. Input file path.
- `--format <auto|json|csv>`: Optional. Defaults to `auto` (infers from file extension).
- `--report-file <path>`: Optional. Defaults to `report/whatsapp-template-upload-<timestamp>.json`.
- `--dry-run`: Optional. Validates and computes names without creating templates.
- `--help`: Show usage.

Exit codes:

- `0`: All rows succeeded.
- `1`: One or more rows failed.
- `2`: CLI/input/setup error before row processing completed.

### Expected input schema

Each row must be an object with:

- `friendlyName` (required)
- `language` (required)
- `category` (required): `UTILITY` or `MARKETING`
- `body` (required)
- `type` (optional): if present, must be `text`

Additional unknown fields are rejected.

### JSON format

Input must be a top-level array of row objects:

```json
[
  {
    "friendlyName": "welcome_message",
    "language": "en",
    "category": "UTILITY",
    "body": "Hello {{customer_name}}, your order {{order_id}} is ready."
  },
  {
    "friendlyName": "promo_message",
    "language": "en",
    "category": "MARKETING",
    "body": "Hi {{1}}, check out our new launch!"
  }
]
```

### CSV format

CSV is header-driven and supports RFC-style quoted values (including commas/newlines in quoted fields).
Expected headers match the row fields:

```csv
friendlyName,language,category,body,type
welcome_message,en,UTILITY,"Hello {{customer_name}}, your order {{order_id}} is ready.",text
promo_message,en,MARKETING,"Hi {{1}}, check out our new launch!",text
```

### Variable and naming behavior

- Variables are read from `body` only.
- Named placeholders like `{{customer_name}}` are converted to numeric placeholders.
- Numeric placeholders like `{{1}}` are accepted as-is.
- Mixing named and numeric placeholders in one body fails that row.
- If a template name collides, uploader auto-renames with `_vN` (`_v2`, `_v3`, ...).
- Failed rows do not permanently reserve names; later rows can still use the original name.

### Submission behavior

- Uploader first tries `createTemplate` with warning acknowledgment disabled and auto-submit enabled.
- If a row has warnings-only validation issues, uploader retries creation with warning acknowledgment, but does not auto-submit for approval.
- Blocking errors fail only that row; processing continues for remaining rows.

## Local Webhook Testing

For Twilio webhooks during local development, expose your server with a tunnel:

```bash
ngrok http 3000
# Update TWILIO_WHATSAPP_WEBHOOK_URL and Twilio Console with the ngrok URL
```

## Deployment (Vercel)

1. Connect your repository to Vercel
2. Configure environment variables in the Vercel dashboard
3. The build script automatically runs migrations
4. Ensure your domain is configured in Twilio/Stripe webhook URLs

## Third-Party Services

| Service | Purpose | Integration |
|---------|---------|-------------|
| [Twilio](https://www.twilio.com/) | WhatsApp messaging, webhook delivery, message status tracking | SDK (`twilio`) + webhooks |
| [Stripe](https://stripe.com/) | Payment processing, subscription management, checkout | SDK (`stripe`) + webhooks |
| [Resend](https://resend.com/) | Transactional email delivery | SDK (`resend`) + webhooks |
| [Upstash Redis](https://upstash.com/) | Caching, rate limiting, auth lockout | SDK (`@upstash/redis`, `@upstash/ratelimit`) |
| [OpenAI](https://openai.com/) | LLM chat responses, audio transcription | Via Vercel AI SDK (`@ai-sdk/openai`) |
| [Anthropic](https://www.anthropic.com/) | LLM chat responses | Via Vercel AI SDK (`@ai-sdk/anthropic`) |
| [Attio](https://attio.com/) | CRM / external user authority, events management | SDK (`attio-ts-sdk`) |
| [Sentry](https://sentry.io/) | Error tracking and monitoring | SDK (`@sentry/nextjs`) |
| [Pushover](https://pushover.net/) | Admin push notifications | Direct HTTP API |
| [Vercel Edge Config](https://vercel.com/docs/storage/edge-config) | Feature flags, AI system prompts | SDK (`@vercel/edge-config`) |
| [Vercel Postgres](https://vercel.com/docs/storage/vercel-postgres) | Primary relational database (managed PostgreSQL) | `postgres` driver + Drizzle ORM |
| [OpenTelemetry](https://opentelemetry.io/) | Distributed tracing and observability | `@opentelemetry/*` + `@vercel/otel` |
| [Svix](https://www.svix.com/) | Webhook signature verification (Resend webhooks) | SDK (`svix`) |

## Development

### Tooling

#### Affected Tests

Run only the tests affected by your local changes instead of the full suite:

```bash
pnpm exec tsx scripts/affected-tests.ts              # list affected test files
pnpm exec tsx scripts/affected-tests.ts --run         # run them with vitest
pnpm exec tsx scripts/affected-tests.ts --base main   # diff against a branch
```

The script uses two strategies to find affected tests:

1. **Dependency graph (Strategy A)** — runs dependency-cruiser over the project and walks reverse imports from every changed source file to discover test files that transitively depend on it.
2. **Mirror paths (Strategy B)** — maps each changed source file to its conventional test location (e.g. `modules/foo/bar.ts` → `tests/modules/foo/bar.test.ts`) and includes it if the file exists.

Results from both strategies are merged and deduplicated.

Additional options: `--verbose`, `--json`, `--summary`, `--help`.
