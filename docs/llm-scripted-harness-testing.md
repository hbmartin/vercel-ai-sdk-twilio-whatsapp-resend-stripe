# Scripted LLM Harness Testing Setup

This project provides a lightweight scripted model harness in `tests/support/mock-llm-harness.ts` for deterministic integration-style tests around LLM orchestration loops.

## Why this harness exists

LLM orchestration tests often need to verify multi-step behavior:

1. First model call requests a tool.
2. Tool executes.
3. Follow-up model call sees tool output and returns final text.

The scripted harness makes this deterministic by queuing exact model responses and assertions per step.

## Core helpers

- `createScriptedLanguageModel({ steps, provider?, modelId? })`
  - Returns `{ model, assertComplete }`.
  - `steps` are consumed in order for each generation call.
  - Each step supports:
    - `label` - used in failure diagnostics.
    - `assert(options)` - optional assertion on raw model call options.
    - `result` - a `LanguageModelV3GenerateResult` returned for that call.
- `createToolCallResult({ toolCallId, toolName, input })`
  - Builds a tool-call generation result with JSON input serialization.
- `createTextResult(text)`
  - Builds a text generation result.

## Recommended pattern

```ts
const harness = createScriptedLanguageModel({
  steps: [
    {
      label: "request completeOnboarding",
      assert: (options) => {
        expect(options.prompt.some((m) => m.role === "system")).toBe(true);
      },
      result: createToolCallResult({
        toolCallId: "tool-call-1",
        toolName: "completeOnboarding",
        input: { summary: "...", profile: { /* ... */ } },
      }),
    },
    {
      label: "final assistant reply",
      assert: (options) => {
        expect(options.prompt.some((m) => m.role === "tool")).toBe(true);
      },
      result: createTextResult("Done."),
    },
  ],
});

// run use-case / responder code

harness.assertComplete();
```

## What to assert

- Prompt composition at each step (`system`, `user`, `tool` messages).
- Tool invocation ordering and payload shape.
- Fallback behavior when final text is empty.
- Full script consumption with `assertComplete()`.

## Failure modes (useful diagnostics)

- **Unexpected extra model call**: throws `Received unexpected language-model call`.
- **Script not fully consumed**: `assertComplete()` throws with remaining step labels.

## When to use this harness

Use it for integration-style tests where you want:

- deterministic LLM behavior,
- end-to-end orchestration coverage,
- no external model/network dependency,
- richer call-level assertions than plain mocks.

For pure unit tests of small functions, regular mocks may still be simpler.
