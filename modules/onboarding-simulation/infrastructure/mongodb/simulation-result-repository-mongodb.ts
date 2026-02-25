import { type Collection, type Db, ObjectId, type WithId } from "mongodb";
import { asUserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { OnboardingProfile } from "@/modules/users/domain/onboarding-profile";
import type {
	SaveSimulationResultParams,
	SimulationResultRepository,
} from "../../application/ports/simulation-result-repository";
import type {
	OnboardingSimulationResult,
	OnboardingSimulationTarget,
} from "../../domain";
import { asOnboardingSimulationResultId } from "../../domain/ids";

const COLLECTION_NAME = "onboarding_simulation_results";

interface SimulationResultDocument {
	adminUserId: string;
	target: OnboardingSimulationTarget;
	profile: OnboardingProfile;
	summary: string;
	enrichedFields: Record<string, string> | null;
	createdAt: string;
}

function toResult(
	doc: WithId<SimulationResultDocument>,
): OnboardingSimulationResult {
	return {
		id: asOnboardingSimulationResultId(doc._id.toHexString()),
		adminUserId: asUserId(doc.adminUserId),
		target: doc.target,
		profile: doc.profile,
		summary: doc.summary,
		enrichedFields: doc.enrichedFields ?? undefined,
		createdAt: doc.createdAt,
	};
}

export interface SimulationResultRepositoryMongoDbDependencies {
	db: Db;
	logger: Logger;
}

export function createSimulationResultRepositoryMongodb(
	deps: SimulationResultRepositoryMongoDbDependencies,
): SimulationResultRepository {
	const collection: Collection<SimulationResultDocument> =
		deps.db.collection(COLLECTION_NAME);

	return {
		async save(params: SaveSimulationResultParams) {
			const doc: SimulationResultDocument = {
				adminUserId: params.adminUserId,
				target: params.target,
				profile: params.profile,
				summary: params.summary,
				enrichedFields: params.enrichedFields ?? null,
				createdAt: params.createdAt,
			};

			const result = await collection.insertOne(doc);

			const id = asOnboardingSimulationResultId(
				result.insertedId.toHexString(),
			);

			deps.logger.info({
				event: "onboarding_simulation.result.saved",
				details: { id, adminUserId: params.adminUserId },
			});

			return id;
		},

		async findById(id) {
			let objectId: ObjectId;
			try {
				objectId = ObjectId.createFromHexString(id);
			} catch {
				return undefined;
			}

			const doc = await collection.findOne({ _id: objectId });
			if (!doc) {
				return undefined;
			}

			return toResult(doc);
		},
	};
}
