# Working Guide
- After adding any code or functionality, write thorough unit tests and check coverage.
- After making any changes always execute `pnpm format:changed && pnpm check && pnpm test:affected` to verify
- After completing work, if you have modified more than 8 files, also run full checks `pnpm test && pnpm b`
- Use `@/hooks/use-async-state` for server-action-driven async loading and other UI async state transitions instead of introducing ad-hoc loading/error/data state patterns.
- Never edit files in lib/db/migrations/ - instead run drizzle `pnpm db:generate` to create migrations
- Whenever there is any confusion or errors, append guidelines to AGENTS.md
- Append your own model name in parentheses to the end of any commit message
- Import infrastructure-only helpers from their infra paths (not module root barrels) to avoid undefined exports.

# Practical Principles
- One file = one purpose (no 800-line “service.ts”).
- No “utils” without a namespace (e.g., shared/transport/httpErrors.ts, not utils.ts).
- Explicit exports per module (modules/users/index.ts) to prevent random deep imports.
- Import rules (ESLint + boundaries):
  - Domain cannot import from infrastructure or transport
  - Transport cannot import other module’s infrastructure directly, only application exports
- Keep route handlers thin (validation → use case → mapping)

# Architecture

The basic architecture is a modular monolith with vertical slices.

## Goals
- Domain/service code depends only on interfaces
- Easy to swap implementations (test doubles, different providers)
- Explicit contracts at boundaries
- No business rules in services.
- Map domain errors → HTTP errors at API layer
- Keeping Next.js at the edge
- Centralize boundary validation + error mapping. Add zod DTOs for all HTTP entrypoints.
- Always use Zod for parsing types from external sources (including form data)

## Layers
- Separate **layers**. 
  - HTTP API e.g. routing and middleware
  - Application / use-cases / services / orchestration
  - Domain entities and pure business logic
  - Infrastructure e.g. DB, message queues, external APIs.
- Separate “what we do” from “how we talk to the world”. Business rules should not know about HTTP, Next.js, headers, DB query builders, etc.
- Dependency direction is one-way
  - `transport (HTTP/webhook) → application → domain → (ports) → infrastructure`
  - Infrastructure can depend on domain/application; domain never depends on infrastructure.

## Boundary rules 

Avoid e.g. transport→DB bypass, god files, inconsistent errors, messy utils. These are symptoms of implicit boundaries. Make them explicit and enforceable.

### Dependency Structure rules

- Inner layers must not import outer layers (domain/app cannot “know” Next.js, Drizzle, Redis, Stripe SDK, etc.).
- Think “ports & adapters”: your app talks to ports; adapters implement ports for Drizzle/Redis/external APIs.
- External API's should use adapter layering to prevent corruption and protect against API changes. External API details should never be exposed to the domain / application / business layers.

### Practical examples

- Transport: route.ts (Next.js Route Handlers) parses/validates input, calls a use case, maps errors → HTTP.
- Application: use cases orchestrate work, own transactions, caching policy, idempotency, and call ports.
- Domain: entities/value objects/invariants/policies. No IO.
- Adapters (infrastructure): Drizzle repositories, Redis cache, Edge Config, Twilio/Stripe/Email SDK wrappers.

### Database Query rules

- Create repository adapters per aggregate / concern, not one mega query file.
- Adapters translate Drizzle/PG errors into application-level errors. Use cases decide what’s retryable vs fatal.

## Implementations
- Make side effects explicit. DB writes, network calls, queues, emails, payments: wrap behind interfaces (“ports”).
- Consistent dependency inversion through simple factory patterns (not DI containers)
- Keep domain types stable and meaningful. Use real types (`User`, `Event`, `Message`) and parse/validate at the edges. Validate at the boundaries, normalize once.
- Errors are part of the design. Use a consistent error model: domain errors vs system errors; map to HTTP/status/logging in one place.
- Observability is a feature. Structured logs, request IDs, event IDs for webhooks, metrics around critical flows.
- Avoid exporting adapters from module index.ts unless you want other modules to couple to them

# Caching Architecture

- Use Cache-Aside (lazy loading) pattern. Suggest write-through / refresh-ahead if needed.
- Wrap cache calls so every get/set/del logs: key, hit/miss, ttl, correlationId, caller name
- Cache logic belongs at the service layer, not the repository layer. Service-level caching is business-aware (when to invalidate based on domain operations).

# Webhooks

- Always bake in idempotency and dedupe
- Log / trace all events
- Always verify signature
- Apply domain changes in a DB transaction
- enqueue side effects (emails, notifications)

## Async offloading options (Stripe webhook processing)

The current implementation processes events synchronously inside the request before returning 200. This is simple but creates a scalability bottleneck under traffic spikes (e.g. month-end subscription renewals). The following options are ranked by complexity:

### Option A — Extend `after()` (lowest effort, already partially used)
Wrap the full `processStripeWebhookEvent` call inside Next.js `after()` so the 200 is returned immediately and all processing (DB reservation, dispatch, persist) happens after the response is flushed. Risk: processing is still tied to the serverless function lifecycle; if the function times out the event is silently dropped. Suitable for low–medium volume.

### Option B — Vercel Workflows (recommended for this stack)
Return 200 immediately, then enqueue a Vercel Workflow run from the route handler. The workflow step calls `processStripeWebhookEvent` inside a `"use step"` function (Node.js runtime, retries, durable execution). Fits the existing workflow infrastructure (see `app/composition/` step pattern). Provides automatic retries and decouples Stripe delivery latency from business-logic execution time. Note: the DB-level idempotency reservation must still happen before enqueue, or in the first workflow step, to prevent duplicate enqueues from Stripe retries.

### Option C — Database-backed job queue (pg-boss)
Insert a job row on webhook receipt (transactionally), return 200. A separate worker (Vercel Cron or background process) polls and processes jobs. Provides exactly-once delivery guarantees and ordered execution if needed. Adds a new dependency (`pg-boss`) and a persistent worker. Best for high-volume workloads where job ordering or complex retry backoff is required.

### Option D — Redis queue (Upstash, already a dependency)
Enqueue a job to Upstash Redis on receipt using `LPUSH`, return 200. A Vercel Cron or Workflow polls via `BRPOP`/`LRANGE`. Uses an existing dependency but lacks the durable transactional guarantees of Option C (Redis writes and DB writes are not atomic). Acceptable if at-least-once delivery and idempotent handlers (already the case) are sufficient.

**Current state:** inline (no queuing). Notifications use `after()` already. If volume grows, migrate to Option B first.

# TypeScript
- **Type everything**: params, returns, config objects, and external integrations; avoid `any`
  - Exception: React function components in `.tsx` files do not need an explicit return type (JSX inference is sufficient); utility/helper functions must still have explicit return types
- **Use interfaces**: for complex types and objects, including ports and DTOs
- **Use namespaces**: for organizing related types and functions
- **Make Illegal States Unrepresentable**: If something should never happen, encode that rule in the type system instead of comments or runtime checks.
  - Discriminated unions instead of flags + nullable fields
  - Narrowed constructors / factory functions
- **Avoid using bare string types** - prefer Branded domain types instead of primitives
  - Brand types especially for strings e.g. phone, email, ID
  - e.g. NormalizedEmail, UserId, ChatId
- **Avoid Type Assertions (as)**: Every as is a potential runtime crash hidden from the compiler.
  - Replace with: Narrowing functions or Exhaustive pattern matching or Refined input types
  - `as const` is very useful and should be used
  - Exception: `as` casts are permitted in test files (`.test.ts`, `.test.tsx`, `.spec.ts`, `.spec.tsx`) where test setup often requires coercing mock/stub types
- **Prefer Union Types Over Boolean Flags**: Boolean flags destroy invariants.
- **Separate Pure Logic from Side Effects**: Functions that return void hide meaning from the compiler.
  - Prefer Pure functions with explicit inputs/outputs.
- **Use a single params object for a function argument when there are optional arguments or arguments of the same type**: this enables safe, name-based destructuring.
- **Add comments to tricky parts of code (no need for obvious comments)**: ensure comments on tricky code capture intent
- **Prefer undefined over null** - except at outer boundaries where it's necessary to communicate absence of a value.
- Always add a `type` attribute to Button component.
- **Never use console.log (except in react components)** - use createLogger from @/modules/kernel/observability; always pass a structured object with an `event` key as the first argument: `logger.info({ event: "name", ... })`
- **Never use multiple set(State) calls consecutively**: prefer a single setState call with an object containing all updates.
- **Never use Date.now()** - prefer an injected Clock port
- **Avoid uninformative method names** - don't use words like "handle" or "process" in names, use descriptive verbs
- **Prefer server actions over API endpoints** - API endpoints should only be used for routes that are necessarily public e.g. webhooks, otherwise use Next.js server actions.
- **Avoid type guard functions** - prefer Zod (e.g. for cache policy)
- **Avoid creating duplicative types** - prefer to use typescript's `Pick` or `Omit` (if using Zod use `.extend`)
- **Use TypeScript types in server actions** - they are internal so we do not need to use Zod types.
- **Never use Parameters<typeof ...>** - prefer destructuring or param object typing (only allowed in tests)
- Zod v4 z.record requires both key and value schemas (e.g., z.record(z.string(), z.string()))

# Composition & Dependency Injection

The codebase uses a three-layer factory pattern for dependency injection without a DI container.

## Layer 1: Module Factories (`modules/*/factory.ts`)

Pure functions that accept all required dependencies and create use cases. No defaults, no caching.

**Rules:**
- Accept instances, not factory functions (no `getMessenger: () => Messenger`)
- No default values - all required deps must be provided
- No caching - always returns a fresh instance

## Layer 2: Composition Roots (`app/composition/*.ts`)

Wrap module factories with defaults and override handling. All fields in override interface are optional.

**Rules:**
- Override interfaces have all fields optional
- Use `??` to apply defaults (never `||`)
- For complex modules, group related deps into resolver functions by concern type

### Resolver Function Guidelines

Use the **hybrid approach**: extract resolvers only when they earn their complexity.

**Extract a resolver when:**
- 3+ dependencies of the same type (e.g., 3+ repositories), OR
- Shared config needed to create multiple deps (e.g., clock used by messenger and aiResponder)

**Inline when:**
- 1-2 deps of a type with independent creation

**Example (from WhatsApp composition):**
```typescript
function createWhatsAppUseCasesWithDefaults(overrides = {}) {
  // RESOLVER: shared config (clock, edgeConfig) + 3 repositories
  const core = resolveCore(overrides);

  // INLINE: aiResponder uses core deps (single dep, but needs shared config)
  const aiResponder = overrides.aiResponder ??
    createWhatsAppAiResponder({ clock: core.clock, edgeConfig: core.edgeConfig });

  // INLINE: simple single deps
  return createWhatsAppUseCases({
    ...core,
    aiResponder,
    messenger: overrides.messenger ?? createWhatsAppMessenger({ clock: core.clock }),
    logger: overrides.logger ?? createWhatsAppLogger(),
    idGenerator: overrides.idGenerator ?? getDefaultIdGenerator(),
    // ...
  });
}
```

## Layer 3: Cached Factory (`createCachedFactory`)

Wraps composition roots to cache singletons when no overrides are provided.

**Behavior:**
- No overrides → returns cached singleton
- Any override provided → creates fresh instance (for testing)

## Key Principles

1. **Override means instance, not factory**: Pass `messenger?: Messenger`, not `getMessenger?: () => Messenger`
2. **Partial overrides are fine**: Only provide what you want to change; defaults fill the rest
3. **Caching is opt-out**: Tests pass overrides to get fresh instances; production uses singletons
   - Any override triggers fresh instance creation to ensure test isolation
   - Even a single override like `{ clock: testClock }` bypasses the cache entirely
4. **Resolver granularity by concern**: Group by what the deps do, not one resolver per dep

# Vercel Workflows

Vercel Workflows use two distinct runtime environments with different capabilities.

## Workflow Functions (`"use workflow"`)

Run in a sandboxed environment **without Node.js access**. Use for pure orchestration only.

**Cannot use:**
- Node.js modules (Sentry SDK, etc.)
- `AsyncLocalStorage` (used by observability/logger)
- `process.env` directly
- Any npm package that depends on Node.js internals

**Can use:**
- Control flow (conditionals, loops, try/catch)
- `Promise.all` and other language primitives
- Calling step functions
- Pure functions that don't depend on Node.js

## Step Functions (`"use step"`)

Run in the Node.js runtime with full access. Use for actual work.

**Can use:**
- All Node.js modules and npm packages
- Logger/observability (`createLogger`)
- Infrastructure adapters (DB, external APIs)
- `process.env` via config modules

## Architecture Pattern

Place step functions in `app/composition/` (the composition root) since they need to instantiate infrastructure dependencies.

```typescript
// app/composition/my-workflow-steps.ts
export async function doWorkStep(params: Params): Promise<Result> {
  "use step";

  const logger = createLogger("my-workflow");
  const repository = createMyRepository();

  logger.info({ event: "step.started", details: params });
  // ... do work with full Node.js access
}

// app/composition/my-workflow.ts
async function myWorkflow(params: Params): Promise<void> {
  "use workflow";

  // Pure orchestration only - no Node.js modules
  if (needsProcessing(params)) {
    await doWorkStep(params);
  }
}
```

# Cross-cutting backend concerns

- **Never use `new Error(...)`**: Throw domain/application specific errors (e.g. `DomainError`, `NotFoundError`), then map them to HTTP responses in a global error handler.
- **Configuration**: Expose a typed `config` module; never access `process.env` all over the codebase.
- **Testing**: Unit-test domain/services in isolation using in-memory mocks of ports; integration-test adapters (DB, external APIs) and a few end-to-end flows.
  - avoid instanceof checks when using vi.resetModules (module class identity changes); prefer property-based assertions like name/code.
  - **Always write integration tests** (PGlite) for repository adapters, especially when using raw `sql` tagged templates or `db.execute`. Unit tests with mocked DB calls do not catch serialization issues (e.g., passing a `Date` object where the driver expects a string). Integration tests exercise the real SQL driver and catch type mismatches at the wire protocol level.
  - **Never use `await import(...)` inside `it()` blocks** to import the module under test. Use a static top-level import instead — Vitest hoists `vi.mock()` calls before all imports, so mocks are always applied. Dynamic imports inside tests break `pnpm test:affected` because dependency-cruiser cannot trace them back to the source file.

## Recent Gotchas

- External-user status filtering should be implemented in `listUsers` via SDK-level filters (do not post-filter results in the use case).
- When mocking `attio-ts-sdk` filters in tests that hit bulk record lookup, include `filters.in` in the mock surface or status-filtered list tests will fail at runtime.
- Parse Attio `listId` once in authority construction and reuse the branded value; avoid re-wrapping with `createListId` per request.
- In files marked with `"use server"`, only export async server actions; move synchronous helpers (e.g., masking/formatters) to adjacent non-server modules and import them.
- The WhatsApp tool-resolution registry is keyed by `ToolName`; registry tests/descriptors should use real tool names and outcomes from the contracts (not arbitrary test-only names), or runtime resolution can fall through and return no result.
- If Biome fails on `noExcessiveLinesPerFunction`/`noExcessiveCognitiveComplexity` for webhook or Stripe adapter flows, extract focused helper functions instead of adding suppressions; when returning a Promise directly from a closure, remove `async` to satisfy `useAwait`.
- Do not modify files unrelated to the current task when they fail lint or dupe or format checks.
- Sheriff `sameTag` on `module:*` does NOT bypass layer rules. Each tag dimension (module, layer) is evaluated independently and ALL must pass. Layer dep rules must include all layers that are legitimately accessed within the same module (e.g., barrel needs ports, use-cases, cache, application, config for re-exporting).
- In PostgreSQL `UPDATE` statements, never qualify `SET` target columns with the table name (e.g., use `"status" = ...`, not `"User"."status" = ...`), and quote camelCase CTE alias references (e.g., `existing."externalSource"`).
- If Biome flags `noExcessiveCognitiveComplexity` in component state updates, extract pure state-transition helpers instead of adding inline branching.
- Never pass `Date` objects into raw `sql` tagged template parameters — Drizzle's `sql` template does not auto-serialize `Date` for the Postgres wire protocol.
- When adding required props to shared UI components (e.g., `ExternalUsersSection` expansion state/handlers), update all component tests and pass explicit defaults (`externalUserDetail`, expansion handlers, expanded ID) to avoid runtime `undefined` access failures.
- In CI on Node 24, prefer Vitest `pool: "forks"` (not `threads`) for suites that initialize/teardown wasm-backed dependencies (for example PGlite), because worker-thread teardown can intermittently crash in V8 (`ThreadIsolation::JitPageReference::UnregisterAllocation`).
- In `introductions/domain`, import kernel errors via `@/modules/kernel/domain` exports (not deep `@/modules/kernel/domain/errors/*` paths) to satisfy sheriff encapsulation rules.
- `pnpm check` can currently fail on existing dependency-cruiser circulars outside the touched scope; treat this as baseline unless the affected modules are part of the task.
- Pages wrapped with `withAdminPermission` must keep the wrapped component signature aligned with the wrapper's expected callable type, or `next build` type-checking will fail.
- In memberships Stripe webhooks, model known event types explicitly as handled; keep truly unknown events unhandled and logged at `error` level by design.
- Use HTTP 400 (not 401) for all invalid/missing Stripe webhook signatures — the Stripe SDK and docs use 400 for verification failures, and 401 implies authentication credentials, which is semantically incorrect.
- Stripe webhook dedup uses `stripeEventId` uniqueness (one DB row per event ID). Stripe can occasionally send two separate Event objects with different IDs for the same business event — the `(eventType, objectId)` pair may therefore appear more than once. Defense: all webhook handlers MUST be idempotent at the business-logic layer (e.g. `processCheckoutCompleted` returns `already_processed`, `syncSubscriptionStatus` is a read-then-write sync). The dispatch log emits `objectId` so operators can detect frequency spikes of semantic duplicates. Do not add a DB-level unique constraint on `(eventType, objectId)` — the same object legitimately generates the same event type multiple times over its lifetime (e.g. `customer.subscription.updated`).
