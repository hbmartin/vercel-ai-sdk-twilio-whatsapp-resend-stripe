import { describe, expect, it, vi } from "vitest";
import { createNotifyAdminOverrideOutcome } from "@/modules/admin";
import { normalizedEmailSchema } from "@/modules/kernel";
import { asUserId } from "@/modules/kernel/domain/ids";

describe("createNotifyAdminOverrideOutcome", () => {
	it("sends acquired alert when override is acquired", async () => {
		const sendAdminAlert = vi.fn().mockResolvedValue(undefined);
		const notifyAdminOverrideOutcome = createNotifyAdminOverrideOutcome({
			notificationGateway: { sendAdminAlert },
		});

		await notifyAdminOverrideOutcome({
			adminEmail: normalizedEmailSchema.parse("admin@example.com"),
			acquireResult: { acquired: true },
		});

		expect(sendAdminAlert).toHaveBeenCalledWith({
			title: "Admin Override Acquired",
			message: "admin@example.com acquired chat override",
		});
	});

	it("sends failure alert when override is held", async () => {
		const sendAdminAlert = vi.fn().mockResolvedValue(undefined);
		const notifyAdminOverrideOutcome = createNotifyAdminOverrideOutcome({
			notificationGateway: { sendAdminAlert },
		});

		await notifyAdminOverrideOutcome({
			adminEmail: normalizedEmailSchema.parse("admin@example.com"),
			acquireResult: {
				acquired: false,
				heldBy: {
					adminId: asUserId("admin-2"),
					adminEmail: normalizedEmailSchema.parse("other@example.com"),
				},
			},
		});

		expect(sendAdminAlert).toHaveBeenCalledWith({
			title: "Admin Override Failed",
			message: "Error: held by another admin",
		});
	});

	it("sends failure alert when an error occurs", async () => {
		const sendAdminAlert = vi.fn().mockResolvedValue(undefined);
		const notifyAdminOverrideOutcome = createNotifyAdminOverrideOutcome({
			notificationGateway: { sendAdminAlert },
		});

		await notifyAdminOverrideOutcome({
			adminEmail: normalizedEmailSchema.parse("admin@example.com"),
			acquireResult: null,
			error: "Something went wrong",
		});

		expect(sendAdminAlert).toHaveBeenCalledWith({
			title: "Admin Override Failed",
			message: "Error: Something went wrong",
		});
	});
});
