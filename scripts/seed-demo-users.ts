import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MongoClient } from "mongodb";
import { parseEnvFileValues } from "./setup-env";

const DEMO_USERS_COLLECTION = "demo_users";

interface DemoUserSeed {
	userId: string;
	email: string;
	phone: string;
	name: string;
	kind: string;
	status: string;
	onboardingProfile: {
		profile: Record<string, unknown>;
		metadata: { completedAt: string; version: 1 };
	};
	onboardingSummary: string;
}

const demoUsers: DemoUserSeed[] = [
	{
		userId: "demo_alice_001",
		email: "demo-alice@example.com",
		phone: "+15550001001",
		name: "Demo Alice Johnson",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["fintech", "payments"],
				connectionPreferences: "Looking to meet founders in B2B SaaS",
				goals90d: "Raise a seed round and find a technical co-founder",
				conversationTopics: ["fundraising", "product-market fit"],
			},
			metadata: { completedAt: "2025-01-15T10:00:00Z", version: 1 },
		},
		onboardingSummary:
			"Fintech founder raising seed, looking for B2B SaaS connections and a technical co-founder.",
	},
	{
		userId: "demo_bob_002",
		email: "demo-bob@example.com",
		phone: "+15550001002",
		name: "Demo Bob Martinez",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["healthcare", "biotech"],
				connectionPreferences: "Interested in meeting investors and advisors",
				goals90d: "Launch clinical trial platform MVP",
				conversationTopics: ["healthtech", "clinical trials", "regulation"],
			},
			metadata: { completedAt: "2025-02-01T14:30:00Z", version: 1 },
		},
		onboardingSummary:
			"Healthtech entrepreneur building a clinical trial platform, seeking investors and regulatory advisors.",
	},
	{
		userId: "demo_carol_003",
		email: "demo-carol@example.com",
		phone: "+15550001003",
		name: "Demo Carol Chen",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["AI", "machine learning", "enterprise software"],
				connectionPreferences:
					"Want to connect with CTOs and engineering leaders",
				goals90d: "Hire senior ML engineers and scale the team",
				conversationTopics: ["hiring", "AI infrastructure", "team building"],
			},
			metadata: { completedAt: "2025-01-20T09:15:00Z", version: 1 },
		},
		onboardingSummary:
			"AI startup CTO scaling engineering team, interested in ML infrastructure and hiring senior engineers.",
	},
	{
		userId: "demo_david_004",
		email: "demo-david@example.com",
		phone: "+15550001004",
		name: "Demo David Park",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["real estate", "proptech"],
				connectionPreferences:
					"Looking for real estate developers and investors",
				goals90d: "Close first commercial property deal",
				conversationTopics: ["commercial real estate", "property management"],
			},
			metadata: { completedAt: "2025-03-05T11:00:00Z", version: 1 },
		},
		onboardingSummary:
			"Proptech founder focused on commercial real estate, seeking developers and property investors.",
	},
	{
		userId: "demo_elena_005",
		email: "demo-elena@example.com",
		phone: "+15550001005",
		name: "Demo Elena Rossi",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["sustainability", "climate tech", "energy"],
				connectionPreferences:
					"Want to meet impact investors and policy makers",
				goals90d: "Secure Series A for carbon capture technology",
				conversationTopics: ["climate", "impact investing", "clean energy"],
			},
			metadata: { completedAt: "2025-02-14T16:45:00Z", version: 1 },
		},
		onboardingSummary:
			"Climate tech founder working on carbon capture, seeking impact investors and policy connections.",
	},
	{
		userId: "demo_frank_006",
		email: "demo-frank@example.com",
		phone: "+15550001006",
		name: "Demo Frank Williams",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["edtech", "online learning"],
				connectionPreferences:
					"Looking for content creators and school administrators",
				goals90d: "Pilot program in 10 schools",
				conversationTopics: ["education", "curriculum design", "ed policy"],
			},
			metadata: { completedAt: "2025-01-28T13:20:00Z", version: 1 },
		},
		onboardingSummary:
			"Edtech founder building adaptive learning platform, seeking school partnerships and content creators.",
	},
	{
		userId: "demo_grace_007",
		email: "demo-grace@example.com",
		phone: "+15550001007",
		name: "Demo Grace Kim",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["consumer", "e-commerce", "D2C"],
				connectionPreferences:
					"Interested in supply chain experts and brand marketers",
				goals90d: "Launch subscription box product line",
				conversationTopics: ["D2C brands", "supply chain", "growth marketing"],
			},
			metadata: { completedAt: "2025-02-08T10:30:00Z", version: 1 },
		},
		onboardingSummary:
			"D2C brand founder launching subscription box product, needs supply chain and marketing expertise.",
	},
	{
		userId: "demo_hector_008",
		email: "demo-hector@example.com",
		phone: "+15550001008",
		name: "Demo Hector Gonzalez",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["cybersecurity", "enterprise"],
				connectionPreferences: "Want to meet CISOs and security researchers",
				goals90d: "Land three enterprise pilots",
				conversationTopics: ["zero trust", "threat detection", "compliance"],
			},
			metadata: { completedAt: "2025-03-01T08:00:00Z", version: 1 },
		},
		onboardingSummary:
			"Cybersecurity startup founder focused on zero-trust architecture, targeting enterprise pilots.",
	},
	{
		userId: "demo_iris_009",
		email: "demo-iris@example.com",
		phone: "+15550001009",
		name: "Demo Iris Nakamura",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["media", "entertainment", "content"],
				connectionPreferences:
					"Looking for media executives and content strategists",
				goals90d: "Grow creator network to 500 active creators",
				conversationTopics: [
					"creator economy",
					"content monetization",
					"streaming",
				],
			},
			metadata: { completedAt: "2025-02-20T15:10:00Z", version: 1 },
		},
		onboardingSummary:
			"Creator economy platform founder, growing creator network and seeking media industry connections.",
	},
	{
		userId: "demo_james_010",
		email: "demo-james@example.com",
		phone: "+15550001010",
		name: "Demo James O'Brien",
		kind: "internal",
		status: "active",
		onboardingProfile: {
			profile: {
				industryExpertise: ["logistics", "supply chain", "operations"],
				connectionPreferences:
					"Interested in warehouse operators and fleet managers",
				goals90d: "Expand to three new metro areas",
				conversationTopics: [
					"last-mile delivery",
					"fleet optimization",
					"warehousing",
				],
			},
			metadata: { completedAt: "2025-01-10T12:00:00Z", version: 1 },
		},
		onboardingSummary:
			"Logistics tech founder optimizing last-mile delivery, expanding into new metro areas.",
	},
];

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

async function main() {
	applyEnvLocalFallbacks();
	const uri = process.env["MONGODB_URI"];
	const database = process.env["MONGODB_DATABASE"] ?? "chatbot";

	if (!uri) {
		console.error("MONGODB_URI environment variable is required");
		process.exit(1);
	}

	const client = new MongoClient(uri);

	try {
		await client.connect();
		const db = client.db(database);
		const collection = db.collection(DEMO_USERS_COLLECTION);

		const existingCount = await collection.countDocuments();
		if (existingCount > 0) {
			console.log(
				`Collection "${DEMO_USERS_COLLECTION}" already has ${existingCount} documents.`,
			);
			console.log("Dropping existing demo users and re-seeding...");
			await collection.deleteMany({});
		}

		const result = await collection.insertMany(demoUsers);
		console.log(
			`Seeded ${result.insertedCount} demo users into "${DEMO_USERS_COLLECTION}" collection.`,
		);

		await collection.createIndex({ userId: 1 }, { unique: true });
		await collection.createIndex({ name: "text" });
		await collection.createIndex({ email: 1 });
		console.log("Created indexes on userId, name (text), and email.");
	} finally {
		await client.close();
	}
}

main().catch((error) => {
	console.error("Failed to seed demo users:", error);
	process.exit(1);
});
