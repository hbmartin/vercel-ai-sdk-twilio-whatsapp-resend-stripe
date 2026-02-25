# How To Add a WhatsApp AI Tool

This guide covers how to add a new tool to the WhatsApp AI flow with the current type-safe descriptor registry.

## Scope

Use this when adding a tool that is callable by the LLM in WhatsApp conversations.

If the tool also needs deterministic fallback messaging based on `toolResults`, follow the descriptor steps too.

## 1. Add the tool contract in `modules/ai/tools`

Create or update a contract file with:

1. `input` schema using Zod.
2. `result` schema using Zod (prefer discriminated unions).
3. Exported TypeScript types inferred from schemas.

Example pattern:

```ts
export const myToolResultSchema = z.discriminatedUnion("status", [
	z.object({ status: z.literal("success"), value: z.string() }),
	z.object({ status: z.literal("error"), reason: z.string() }),
]);

export type MyToolResult = z.infer<typeof myToolResultSchema>;
```

## 2. Implement the tool adapter in `modules/ai/tools`

Add `createMyTool(...)` using the AI SDK `tool(...)` helper, parse input with the schema, and return the typed result.

Keep business logic in use cases/services and keep the tool wrapper thin.

## 3. Export the tool from module barrels

Update:

1. `modules/ai/tools/index.ts`
2. `modules/ai/index.ts`

Export both the tool factory and the result schema/type used downstream.

## 4. Wire tool availability in `createToolsForUser`

Update `modules/ai/tools/index.ts` `createToolsForUser(...)`:

1. Add the dependency to `CreateToolsForUserParams`.
2. Add the tool registration behind the correct user-state gate.

If new dependencies are needed in WhatsApp responder composition, update:

1. `modules/whatsapp/infrastructure/ai/responder/contracts-dependencies.ts`
2. `app/composition/whatsapp-webhook-deps.ts`
3. Any relevant module/composition factory overrides.

## 5. If tool needs fallback resolution, add descriptor typing

### 5.1 Extend tool unions in responder contracts

Update `modules/whatsapp/infrastructure/ai/responder/contracts.ts`:

1. Add the tool to `ParsedToolResult` with `toolName` + typed `output`.
2. Add the tool to `ToolResolutionResult` with `toolName` + typed `outcome`.

This keeps `ToolName`, `ToolOutputByName<T>`, and `ToolResolutionByName<T>` exhaustive and type-safe.

### 5.2 Add descriptor implementation

Update `modules/whatsapp/infrastructure/ai/responder/tool-descriptors.ts`:

1. Add `myToolDescriptor: ToolResolutionDescriptor<"myTool">`.
2. Use the tool result schema for `schema`.
3. Set `successOutcome` to the exact success outcome for escalation behavior.
4. Return only outcomes valid for that tool.

Prefer `Extract<...>` when narrowing status-specific payloads.

### 5.3 Register descriptor with exhaustiveness

Update `modules/whatsapp/infrastructure/ai/responder/tool-result-resolution.ts`:

1. Add descriptor to the `descriptors` object.
2. Keep the `satisfies { [K in ToolName]: ToolResolutionDescriptor<K> }` check.

If a `ToolName` is added but not registered, TypeScript should fail.

## 6. Ensure registry safety behavior

`createToolResolutionRegistry(...)` now logs and skips duplicate `toolName` registrations, preserving the first descriptor.

Do not rely on duplicate names; each tool must have a single descriptor.

## 7. Tests to add/update

Update tests in:

1. `tests/modules/whatsapp/infrastructure/ai/tool-result-resolution.test.ts`
2. `tests/modules/whatsapp/infrastructure/ai/tool-resolution-registry.test.ts`

Required coverage:

1. Successful resolution path.
2. Non-success outcome path.
3. Malformed output parse failure path.
4. Unknown tool skip behavior.
5. Duplicate descriptor handling (first kept, warning logged).
6. Compile-time outcome safety check for descriptor `resolve` return type.

## 8. Validation commands (required)

After changes, run:

```bash
pnpm format:changed && pnpm check && pnpm test
```

Fix format issues even if unrelated.

## Common pitfalls

1. Adding a tool factory but not exporting it from both `modules/ai/tools/index.ts` and `modules/ai/index.ts`.
2. Adding a `ToolName` without adding its descriptor registration.
3. Returning an outcome string in `resolve` that is not valid for that specific tool.
4. Registering duplicate descriptor names and assuming last-wins behavior.
