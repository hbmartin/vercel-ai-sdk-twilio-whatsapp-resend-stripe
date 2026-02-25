import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveSimulationResultParams } from "@/modules/onboarding-simulation/application/ports/simulation-result-repository";
import type { OnboardingSimulationTarget } from "@/modules/onboarding-simulation/domain";
import { createSimulationResultRepositoryMongodb } from "@/modules/onboarding-simulation/infrastructure/mongodb/simulation-result-repository-mongodb";
import type { OnboardingProfile } from "@/modules/users/domain/onboarding-profile";

const mockInsertOne = vi.fn();
const mockFindOne = vi.fn();
const mockCollection = {
	insertOne: mockInsertOne,
	findOne: mockFindOne,
};
const mockDb = {
	collection: vi.fn().mockReturnValue(mockCollection),
};
const mockLogger = {
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
};

const sampleTarget: OnboardingSimulationTarget = {
	name: "Jane Doe",
	email: "jane@example.com",
	externalRef: "ext-ref-123",
	externalSource: "attio",
};

const sampleProfile: OnboardingProfile = {
	industryExpertise: ["fintech"],
	connectionPreferences: "investors",
	socialStyle: "formal",
	geographicPreferences: ["US"],
};

describe("SimulationResultRepositoryMongodb", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	function createRepository() {
		return createSimulationResultRepositoryMongodb({
			db: mockDb as never,
			logger: mockLogger as never,
		});
	}

	describe("save", () => {
		it("inserts document with correct fields and returns the ID", async () => {
			const insertedId = new ObjectId();
			mockInsertOne.mockResolvedValueOnce({ insertedId });

			const repo = createRepository();

			const params: SaveSimulationResultParams = {
				adminUserId: "admin-user-1" as never,
				target: sampleTarget,
				profile: sampleProfile,
				summary: "Simulation summary text",
				enrichedFields: { company: "Acme Corp" },
				createdAt: "2026-02-19T10:00:00.000Z",
			};

			const id = await repo.save(params);

			expect(id).toBe(insertedId.toHexString());
			expect(mockInsertOne).toHaveBeenCalledOnce();
			expect(mockInsertOne).toHaveBeenCalledWith({
				adminUserId: "admin-user-1",
				target: sampleTarget,
				profile: sampleProfile,
				summary: "Simulation summary text",
				enrichedFields: { company: "Acme Corp" },
				createdAt: "2026-02-19T10:00:00.000Z",
			});
			expect(mockLogger.info).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "onboarding_simulation.result.saved",
					details: expect.objectContaining({
						id: insertedId.toHexString(),
						adminUserId: "admin-user-1",
					}),
				}),
			);
		});

		it("stores null for enrichedFields when undefined", async () => {
			const insertedId = new ObjectId();
			mockInsertOne.mockResolvedValueOnce({ insertedId });

			const repo = createRepository();

			const params: SaveSimulationResultParams = {
				adminUserId: "admin-user-2" as never,
				target: sampleTarget,
				profile: sampleProfile,
				summary: "No enriched fields",
				enrichedFields: undefined,
				createdAt: "2026-02-19T11:00:00.000Z",
			};

			await repo.save(params);

			expect(mockInsertOne).toHaveBeenCalledWith(
				expect.objectContaining({ enrichedFields: null }),
			);
		});
	});

	describe("findById", () => {
		it("returns the result when found", async () => {
			const objectId = new ObjectId();
			const doc = {
				_id: objectId,
				adminUserId: "admin-user-1",
				target: sampleTarget,
				profile: sampleProfile,
				summary: "Found result",
				enrichedFields: { title: "CEO" },
				createdAt: "2026-02-19T10:00:00.000Z",
			};
			mockFindOne.mockResolvedValueOnce(doc);

			const repo = createRepository();
			const result = await repo.findById(objectId.toHexString() as never);

			expect(result).toEqual({
				id: objectId.toHexString(),
				adminUserId: "admin-user-1",
				target: sampleTarget,
				profile: sampleProfile,
				summary: "Found result",
				enrichedFields: { title: "CEO" },
				createdAt: "2026-02-19T10:00:00.000Z",
			});
			expect(mockFindOne).toHaveBeenCalledWith({
				_id: expect.objectContaining({
					toHexString: expect.any(Function),
				}),
			});
		});

		it("maps null enrichedFields to undefined", async () => {
			const objectId = new ObjectId();
			const doc = {
				_id: objectId,
				adminUserId: "admin-user-1",
				target: sampleTarget,
				profile: sampleProfile,
				summary: "Null enriched",
				enrichedFields: null,
				createdAt: "2026-02-19T10:00:00.000Z",
			};
			mockFindOne.mockResolvedValueOnce(doc);

			const repo = createRepository();
			const result = await repo.findById(objectId.toHexString() as never);

			expect(result?.enrichedFields).toBeUndefined();
		});

		it("returns undefined for non-existent ID", async () => {
			mockFindOne.mockResolvedValueOnce(null);

			const repo = createRepository();
			const nonExistentId = new ObjectId().toHexString();
			const result = await repo.findById(nonExistentId as never);

			expect(result).toBeUndefined();
			expect(mockFindOne).toHaveBeenCalledOnce();
		});

		it("returns undefined for invalid ObjectId format", async () => {
			const repo = createRepository();
			const result = await repo.findById("not-a-valid-objectid" as never);

			expect(result).toBeUndefined();
			expect(mockFindOne).not.toHaveBeenCalled();
		});
	});
});
