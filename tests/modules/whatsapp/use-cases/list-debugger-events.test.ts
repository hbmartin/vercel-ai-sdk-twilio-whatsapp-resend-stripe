import { describe, expect, it, vi } from "vitest";
import type { DebuggerEventRepository } from "@/modules/whatsapp/application/ports/debugger-event-repository";
import { createListDebuggerEvents } from "@/modules/whatsapp/application/use-cases/list-debugger-events";

const buildDebuggerEventRepository = (
	overrides: Partial<DebuggerEventRepository> = {},
): DebuggerEventRepository => ({
	save: vi.fn(),
	listRecent: vi.fn().mockResolvedValue([]),
	countByLevel: vi.fn(),
	...overrides,
});

describe("list-debugger-events use case", () => {
	it("returns recent events", async () => {
		const repository = buildDebuggerEventRepository({
			listRecent: vi.fn().mockResolvedValue([
				{
					id: "event-1",
					twilioSid: "NO00000000000000000000000000000123",
					level: "ERROR",
					receivedAt: new Date("2024-03-01T10:00:00Z"),
				},
			]),
		});

		const listDebuggerEvents = createListDebuggerEvents({
			debuggerEventRepository: repository,
		});

		const result = await listDebuggerEvents({ limit: 5 });

		expect(result.events).toHaveLength(1);
		expect(repository.listRecent).toHaveBeenCalledWith({ limit: 5 });
	});
});
