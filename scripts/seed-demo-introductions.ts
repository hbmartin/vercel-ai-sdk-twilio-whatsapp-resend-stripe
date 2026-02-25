import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Collection, type Db, MongoClient, type ObjectId } from "mongodb";
import { z } from "zod";
import {
	ConfigurationError,
	InternalError,
} from "@/modules/kernel/domain/errors";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import { parseEnvFileValues } from "./setup-env";

const DEMO_REQUESTS_COLLECTION = "demo_introduction_requests";
const DEMO_INTRODUCTIONS_COLLECTION = "demo_introductions";

const logger = createLogger("scripts.seed-demo-introductions");

const seedEnvironmentSchema = z.object({
	MONGODB_URI: z
		.string()
		.trim()
		.min(1, "MONGODB_URI environment variable is required"),
	MONGODB_DATABASE: z.string().trim().min(1).optional().default("chatbot"),
});

export interface SeedEnvironment {
	uri: string;
	database: string;
}

export interface DemoRequestSeed {
	requesterUserId: string;
	originalMessages: Array<{
		messageId: string;
		text: string;
		createdAt: string;
		channel: "chat";
	}>;
	structuredCriteria: Record<string, unknown>;
	notes: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface FulfilledRequestSeed extends DemoRequestSeed {
	seedId: string;
}

export interface DemoIntroductionSeed {
	requestId: string;
	createdByAdminId: string | null;
	user1Id: string;
	user2Id: string;
	pairKey: string;
	aiIntro: string;
	editedIntro: string;
	user1EmailId: string | null;
	user2EmailId: string | null;
	promptVersion: number;
	createdAt: string;
}

export interface IntroductionSpec {
	requestSeedId: string;
	user1Id: string;
	user2Id: string;
	createdByAdminId: string;
	aiIntro: string;
	createdAt: string;
}

export function toPairKey(user1Id: string, user2Id: string): string {
	return [user1Id, user2Id].sort().join("::");
}

const FULFILLED_REQUESTS: FulfilledRequestSeed[] = [
	{
		seedId: "alice-impact",
		requesterUserId: "demo_alice_001",
		originalMessages: [
			{
				messageId: "msg_alice_001",
				text: "I'm a fintech founder currently raising my seed round and I'd love to connect with someone working at the intersection of finance and sustainability — ideally an impact investor or a founder who has successfully bridged those two worlds. I want a warm introduction, not a cold pitch.",
				createdAt: "2025-04-02T10:15:00Z",
				channel: "chat",
			},
		],
		structuredCriteria: {
			industries: ["sustainability", "impact investing", "climate tech"],
			goalType: "investor_or_founder",
			warmth: "warm",
		},
		notes:
			"Alice is specifically looking for someone who understands fintech-meets-climate.",
		createdAt: "2025-04-02T10:15:00Z",
		updatedAt: "2025-04-02T10:15:00Z",
	},
	{
		seedId: "bob-ml-health",
		requesterUserId: "demo_bob_002",
		originalMessages: [
			{
				messageId: "msg_bob_001",
				text: "I'm building a clinical trial data platform and I'm looking to meet someone doing serious ML or AI work — especially if they've worked with health data or have thought hard about data quality and model reliability in regulated industries. Happy to talk about collaboration or just learn from each other.",
				createdAt: "2025-04-10T14:30:00Z",
				channel: "chat",
			},
		],
		structuredCriteria: {
			industries: ["AI", "machine learning", "healthtech"],
			goalType: "technical_collaboration",
			regulated: true,
		},
		notes: null,
		createdAt: "2025-04-10T14:30:00Z",
		updatedAt: "2025-04-10T14:30:00Z",
	},
	{
		seedId: "grace-logistics",
		requesterUserId: "demo_grace_007",
		originalMessages: [
			{
				messageId: "msg_grace_001",
				text: "I'm launching a D2C subscription box and I'm running into real supply chain headaches — fulfillment partners, last-mile cost, inventory forecasting. I'd love to be introduced to someone who's actually solved these problems operationally, not just in theory.",
				createdAt: "2025-04-15T09:00:00Z",
				channel: "chat",
			},
		],
		structuredCriteria: {
			industries: ["logistics", "supply chain", "fulfillment"],
			goalType: "operational_expertise",
			stage: "pre-launch",
		},
		notes: "Grace wants practical operational advice, not investor intros.",
		createdAt: "2025-04-15T09:00:00Z",
		updatedAt: "2025-04-15T09:00:00Z",
	},
];

const OPEN_REQUESTS: DemoRequestSeed[] = [
	{
		requesterUserId: "demo_hector_008",
		originalMessages: [
			{
				messageId: "msg_hector_001",
				text: "I'm trying to land our first three enterprise pilots for a zero-trust security product. I need introductions to CISOs, VP of Security, or security architects at companies with 500+ employees — ideally someone who has felt the pain of legacy VPN architecture firsthand.",
				createdAt: "2025-04-18T08:00:00Z",
				channel: "chat",
			},
		],
		structuredCriteria: {
			targetRoles: ["CISO", "VP Security", "Security Architect"],
			companySize: "500+",
			industries: ["enterprise", "cybersecurity"],
			goalType: "enterprise_pilot",
		},
		notes:
			"High priority — Hector is closing a funding round contingent on pilot commitments.",
		createdAt: "2025-04-18T08:00:00Z",
		updatedAt: "2025-04-18T08:00:00Z",
	},
	{
		requesterUserId: "demo_frank_006",
		originalMessages: [
			{
				messageId: "msg_frank_001",
				text: "I need to run pilots in 10 schools this semester. Looking to meet principals, curriculum directors, or ed-tech program managers who have authority to approve a software pilot — ideally in a district that's already thinking about adaptive or personalized learning. K-12 focus.",
				createdAt: "2025-04-20T13:00:00Z",
				channel: "chat",
			},
		],
		structuredCriteria: {
			targetRoles: ["Principal", "Curriculum Director", "Ed-tech Coordinator"],
			level: "K-12",
			goalType: "pilot_program",
			industries: ["education"],
		},
		notes: null,
		createdAt: "2025-04-20T13:00:00Z",
		updatedAt: "2025-04-20T13:00:00Z",
	},
];

const INTRODUCTION_SPECS: IntroductionSpec[] = [
	{
		requestSeedId: "alice-impact",
		user1Id: "demo_alice_001",
		user2Id: "demo_elena_005",
		createdByAdminId: "admin_demo_001",
		aiIntro:
			"Alice Johnson is a fintech founder raising her seed round, building payments infrastructure for impact-driven businesses. Elena Rossi is working on carbon capture technology and actively seeking impact investors and co-builders who understand both the financial and scientific sides of the climate transition. Both are operating at the intersection of capital and sustainability — Alice from the infrastructure side, Elena from the deep-tech side. This introduction could unlock a meaningful investment conversation, a co-investor introduction, or simply a valuable strategic relationship between two founders who are solving adjacent problems.",
		createdAt: "2025-04-03T11:00:00Z",
	},
	{
		requestSeedId: "bob-ml-health",
		user1Id: "demo_bob_002",
		user2Id: "demo_carol_003",
		createdByAdminId: "admin_demo_001",
		aiIntro:
			"Bob Martinez is building a clinical trial platform and thinking hard about how to make health data more reliable, structured, and usable for downstream analysis. Carol Chen is a CTO scaling ML infrastructure at an AI startup and hiring senior ML engineers. Both are operating at the frontier of regulated data and machine learning — Bob from the domain problem side, Carol from the engineering capability side. There's a real opportunity here for Carol's ML expertise to inform Bob's data pipeline architecture, and for Bob's domain knowledge to shape how Carol's team thinks about model reliability in high-stakes environments.",
		createdAt: "2025-04-11T15:00:00Z",
	},
	{
		requestSeedId: "grace-logistics",
		user1Id: "demo_grace_007",
		user2Id: "demo_james_010",
		createdByAdminId: "admin_demo_001",
		aiIntro:
			"Grace Kim is launching a D2C subscription box and facing real operational challenges around fulfillment partners, last-mile delivery cost, and inventory forecasting as she scales. James O'Brien has spent years building and optimizing logistics operations across multiple metro areas and is now expanding his tech platform to new markets. Grace needs exactly the operational depth James has built, and James may find in Grace a compelling early D2C client and a case study for his expansion. This introduction is practical and transactional — two people who can immediately help each other.",
		createdAt: "2025-04-16T10:00:00Z",
	},
];

interface SeedSummary {
	fulfilledRequests: number;
	openRequests: number;
	introductions: number;
}

interface SeedRequestsParams {
	collection: Collection<DemoRequestSeed>;
	collectionName: string;
	requests: DemoRequestSeed[];
	label: string;
	logger: Logger;
}

interface BuildIntroductionDocsParams {
	specs: IntroductionSpec[];
	requestIdBySeedId: Map<string, ObjectId>;
}

interface MapFulfilledRequestIdsParams {
	fulfilledRequests: FulfilledRequestSeed[];
	insertedIds: ObjectId[];
}

interface CollectionSet {
	requestsCollection: Collection<DemoRequestSeed>;
	introductionsCollection: Collection<DemoIntroductionSeed>;
}

interface ClearCollectionsParams extends CollectionSet {
	logger: Logger;
}

interface CreateIndexesParams extends CollectionSet {
	logger: Logger;
}

function toRequestDocument(seed: FulfilledRequestSeed): DemoRequestSeed {
	const { seedId: _seedId, ...request } = seed;
	return request;
}

export function parseSeedEnvironment(env: NodeJS.ProcessEnv): SeedEnvironment {
	const result = seedEnvironmentSchema.safeParse(env);
	if (!result.success) {
		throw new ConfigurationError(
			"Invalid MongoDB seed configuration for demo introductions.",
			{
				issues: result.error.issues.map((issue) => ({
					path: issue.path.join("."),
					message: issue.message,
				})),
			},
		);
	}

	return {
		uri: result.data.MONGODB_URI,
		database: result.data.MONGODB_DATABASE,
	};
}

async function seedRequests(params: SeedRequestsParams): Promise<ObjectId[]> {
	const result = await params.collection.insertMany(params.requests);
	const ids = Object.values(result.insertedIds);

	params.logger.info({
		event: "demoIntroductions.requestsSeeded",
		details: {
			collection: params.collectionName,
			label: params.label,
			insertedCount: ids.length,
		},
	});

	return ids;
}

export function mapFulfilledRequestIds(
	params: MapFulfilledRequestIdsParams,
): Map<string, ObjectId> {
	if (params.fulfilledRequests.length !== params.insertedIds.length) {
		throw new InternalError(
			"Mismatch between fulfilled request seeds and inserted MongoDB ids.",
			{
				seedCount: params.fulfilledRequests.length,
				insertedIdCount: params.insertedIds.length,
			},
		);
	}

	const requestIdBySeedId = new Map<string, ObjectId>();
	for (const [index, request] of params.fulfilledRequests.entries()) {
		if (requestIdBySeedId.has(request.seedId)) {
			throw new InternalError("Duplicate fulfilled request seedId found.", {
				seedId: request.seedId,
			});
		}

		const objectId = params.insertedIds[index];
		if (!objectId) {
			throw new InternalError("Missing ObjectId for fulfilled request seed.", {
				index,
				seedId: request.seedId,
			});
		}

		requestIdBySeedId.set(request.seedId, objectId);
	}

	return requestIdBySeedId;
}

export function buildIntroductionDocs(
	params: BuildIntroductionDocsParams,
): DemoIntroductionSeed[] {
	return params.specs.map((spec) => {
		const requestObjectId = params.requestIdBySeedId.get(spec.requestSeedId);
		if (!requestObjectId) {
			throw new InternalError(
				"No ObjectId found for introduction request seed.",
				{ requestSeedId: spec.requestSeedId },
			);
		}

		return {
			requestId: requestObjectId.toHexString(),
			createdByAdminId: spec.createdByAdminId,
			user1Id: spec.user1Id,
			user2Id: spec.user2Id,
			pairKey: toPairKey(spec.user1Id, spec.user2Id),
			aiIntro: spec.aiIntro,
			editedIntro: spec.aiIntro,
			user1EmailId: null,
			user2EmailId: null,
			promptVersion: 1,
			createdAt: spec.createdAt,
		};
	});
}

function getCollections(db: Db): CollectionSet {
	return {
		requestsCollection: db.collection<DemoRequestSeed>(
			DEMO_REQUESTS_COLLECTION,
		),
		introductionsCollection: db.collection<DemoIntroductionSeed>(
			DEMO_INTRODUCTIONS_COLLECTION,
		),
	};
}

async function clearDemoCollections(
	params: ClearCollectionsParams,
): Promise<void> {
	const [existingRequests, existingIntroductions] = await Promise.all([
		params.requestsCollection.countDocuments(),
		params.introductionsCollection.countDocuments(),
	]);

	if (existingRequests > 0) {
		await params.requestsCollection.deleteMany({});
		params.logger.info({
			event: "demoIntroductions.collectionCleared",
			details: {
				collection: DEMO_REQUESTS_COLLECTION,
				deletedCount: existingRequests,
			},
		});
	}

	if (existingIntroductions > 0) {
		await params.introductionsCollection.deleteMany({});
		params.logger.info({
			event: "demoIntroductions.collectionCleared",
			details: {
				collection: DEMO_INTRODUCTIONS_COLLECTION,
				deletedCount: existingIntroductions,
			},
		});
	}
}

async function createDemoIndexes(params: CreateIndexesParams): Promise<void> {
	await Promise.all([
		params.requestsCollection.createIndex({ requesterUserId: 1 }),
		params.requestsCollection.createIndex({ createdAt: -1 }),
	]);

	await Promise.all([
		params.introductionsCollection.createIndex({ requestId: 1 }),
		params.introductionsCollection.createIndex(
			{ pairKey: 1 },
			{ unique: true },
		),
		params.introductionsCollection.createIndex({ user1Id: 1, user2Id: 1 }),
	]);

	params.logger.info({
		event: "demoIntroductions.indexesCreated",
		details: {
			requestsCollection: DEMO_REQUESTS_COLLECTION,
			introductionsCollection: DEMO_INTRODUCTIONS_COLLECTION,
		},
	});
}

async function seedDemoIntroductions(params: {
	db: Db;
	logger: Logger;
}): Promise<SeedSummary> {
	const collections = getCollections(params.db);
	await clearDemoCollections({ ...collections, logger: params.logger });

	const fulfilledRequestIds = await seedRequests({
		collection: collections.requestsCollection,
		collectionName: DEMO_REQUESTS_COLLECTION,
		requests: FULFILLED_REQUESTS.map(toRequestDocument),
		label: "fulfilled requests",
		logger: params.logger,
	});

	const requestIdBySeedId = mapFulfilledRequestIds({
		fulfilledRequests: FULFILLED_REQUESTS,
		insertedIds: fulfilledRequestIds,
	});

	await seedRequests({
		collection: collections.requestsCollection,
		collectionName: DEMO_REQUESTS_COLLECTION,
		requests: OPEN_REQUESTS,
		label: "open requests",
		logger: params.logger,
	});

	const introductionDocs = buildIntroductionDocs({
		specs: INTRODUCTION_SPECS,
		requestIdBySeedId,
	});

	const introResult =
		await collections.introductionsCollection.insertMany(introductionDocs);
	params.logger.info({
		event: "demoIntroductions.introductionsSeeded",
		details: {
			collection: DEMO_INTRODUCTIONS_COLLECTION,
			insertedCount: introResult.insertedCount,
		},
	});

	await createDemoIndexes({ ...collections, logger: params.logger });

	return {
		fulfilledRequests: FULFILLED_REQUESTS.length,
		openRequests: OPEN_REQUESTS.length,
		introductions: introductionDocs.length,
	};
}

function applyEnvLocalFallbacks(): void {
	try {
		const content = readFileSync(resolve(process.cwd(), ".env.local"), "utf-8");
		for (const [key, value] of parseEnvFileValues(content)) {
			if (process.env[key] === undefined) {
				process.env[key] = value;
			}
		}
	} catch {
		// .env.local not found or unreadable
	}
}

export async function main(): Promise<void> {
	applyEnvLocalFallbacks();
	const seedEnvironment = parseSeedEnvironment(process.env);
	const client = new MongoClient(seedEnvironment.uri);

	try {
		await client.connect();
		const summary = await seedDemoIntroductions({
			db: client.db(seedEnvironment.database),
			logger,
		});

		logger.info({
			event: "demoIntroductions.seedCompleted",
			details: { ...summary },
		});
	} finally {
		await client.close();
	}
}

const currentScriptPath = resolve(fileURLToPath(import.meta.url));
const invokedScriptPath = process.argv[1] ? resolve(process.argv[1]) : "";

if (invokedScriptPath === currentScriptPath) {
	main().catch((error) => {
		const message = error instanceof Error ? error.message : String(error);
		logger.error({
			event: "demoIntroductions.seedFailed",
			error: message,
			exception: error,
		});
		process.exit(1);
	});
}
