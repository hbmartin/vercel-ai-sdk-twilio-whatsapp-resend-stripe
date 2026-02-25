import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import type { E164PhoneNumber } from "@/modules/kernel/domain/phone";
import { DuplicateUserError } from "@/modules/users/domain";

const mockGetUserByEmail = vi.fn();
const mockCreateUser = vi.fn();

vi.mock("@/app/composition/users", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/users")>();
	return {
		...actual,
		getUserUseCases: () => ({
			getUserByEmail: mockGetUserByEmail,
			createUser: mockCreateUser,
			updateUser: vi.fn(),
		}),
	};
});

vi.mock("@/app/composition/clock", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/clock")>();
	return {
		...actual,
		getDefaultClock: () => ({
			now: () => new Date(1000),
		}),
	};
});

const mockAssertAdminAuth = vi.fn();
vi.mock("@/app/admin/actions/auth-utils", () => ({
	assertAdminAuth: (permissionKey: string) =>
		mockAssertAdminAuth(permissionKey),
}));

describe("addUser server action", () => {
	const VALID_PASSWORD = "StrongPass123!";

	beforeEach(() => {
		vi.clearAllMocks();
	});

	const buildFormData = (data: {
		name?: string;
		email?: string;
		password?: string;
		phone?: string;
	}): FormData => {
		const formData = new FormData();
		if (data.name) {
			formData.append("name", data.name);
		}
		if (data.email) {
			formData.append("email", data.email);
		}
		if (data.password) {
			formData.append("password", data.password);
		}
		if (data.phone) {
			formData.append("phone", data.phone);
		}
		return formData;
	};

	describe("authorization", () => {
		it("returns forbidden when user is not authorized", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: false });

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("forbidden");
			expect(mockCreateUser).not.toHaveBeenCalled();
		});

		it("uses USERS_WRITE permission key", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });
			mockCreateUser.mockResolvedValue(undefined);

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			await addUser({ status: "idle" }, formData);

			expect(mockAssertAdminAuth).toHaveBeenCalledWith("admin:users:write");
		});
	});

	describe("validation", () => {
		it("returns invalid_data for invalid email", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "not-an-email",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("invalid_data");
			expect(mockCreateUser).not.toHaveBeenCalled();
		});

		it("returns invalid_data for short password", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: "short",
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("invalid_data");
		});

		it("returns invalid_data for invalid phone number", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "not-a-phone",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("invalid_data");
		});

		it("returns invalid_data for missing fields", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = new FormData();

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("invalid_data");
		});
	});

	describe("duplicate checks", () => {
		it("returns user_exists when email already exists", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });
			mockCreateUser.mockRejectedValue(
				new DuplicateUserError({
					email: "existing@example.com" as NormalizedEmail,
					phone: "+15551234567" as E164PhoneNumber,
					conflictField: "email",
				}),
			);

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "Existing User",
				email: "existing@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("user_exists");
			expect(mockCreateUser).toHaveBeenCalled();
			expect(mockGetUserByEmail).not.toHaveBeenCalled();
		});

		it("returns phone_exists when phone already exists", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });
			mockCreateUser.mockRejectedValue(
				new DuplicateUserError({
					email: "new@example.com" as NormalizedEmail,
					phone: "+15551234567" as E164PhoneNumber,
					conflictField: "phone",
				}),
			);

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("phone_exists");
			expect(mockCreateUser).toHaveBeenCalled();
			expect(mockGetUserByEmail).not.toHaveBeenCalled();
		});

		it("returns user_exists when conflict field is unknown", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });
			mockCreateUser.mockRejectedValue(
				new DuplicateUserError({
					email: "new@example.com" as NormalizedEmail,
					phone: "+15551234567" as E164PhoneNumber,
					conflictField: "unknown",
				}),
			);

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("user_exists");
		});
	});

	describe("successful creation", () => {
		it("creates user and returns success", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });
			mockCreateUser.mockResolvedValue(undefined);

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("success");
			expect(mockCreateUser).toHaveBeenCalledWith({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});
		});

		it("includes timestamp in success response", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });
			mockCreateUser.mockResolvedValue(undefined);

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.timestamp).toBe(1000);
		});
	});

	describe("error handling", () => {
		it("returns failed when createUser throws", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });
			mockCreateUser.mockRejectedValue(new Error("Database error"));

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.status).toBe("failed");
		});

		it("includes timestamp in error response", async () => {
			mockAssertAdminAuth.mockResolvedValue({ authorized: true });
			mockCreateUser.mockRejectedValue(new Error("Database error"));

			const { addUser } = await import("@/app/admin/actions/users/add-user");

			const formData = buildFormData({
				name: "New User",
				email: "new@example.com",
				password: VALID_PASSWORD,
				phone: "+15551234567",
			});

			const result = await addUser({ status: "idle" }, formData);

			expect(result.timestamp).toBe(1000);
		});
	});
});
