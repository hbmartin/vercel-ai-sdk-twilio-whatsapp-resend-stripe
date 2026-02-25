import type { asUserId } from "@/modules/kernel/domain";
import { parseUserRecord, type User } from "@/modules/users/domain";
import type { MongoDbPort, MongoDocumentWithId } from "./mongo-db-port";

const DEMO_USERS_COLLECTION = "demo_users";

export interface DemoUserDocument {
	userId: string;
	email: string;
	phone: string;
	name: string;
	kind: string;
	status: string;
	externalSource?: string | null;
	externalRef?: string | null;
	lastExternalVerificationAt?: string | null;
	onboardingProfile?: Record<string, unknown> | null;
	onboardingSummary?: string | null;
}

export function getDemoUsersCollection(db: MongoDbPort) {
	return db.collection<DemoUserDocument>(DEMO_USERS_COLLECTION);
}

export function mapDemoUserDoc(
	doc: MongoDocumentWithId<DemoUserDocument>,
): User {
	return parseUserRecord({
		id: doc.userId,
		email: doc.email,
		phone: doc.phone,
		name: doc.name,
		kind: doc.kind,
		status: doc.status,
		externalSource: doc.externalSource,
		externalRef: doc.externalRef,
		lastExternalVerificationAt: doc.lastExternalVerificationAt
			? new Date(doc.lastExternalVerificationAt)
			: null,
		onboardingProfile: doc.onboardingProfile,
		onboardingSummary: doc.onboardingSummary,
	});
}

export async function findDemoUserById(params: {
	db: MongoDbPort;
	userId: string;
}): Promise<User | null> {
	const collection = getDemoUsersCollection(params.db);
	const doc = await collection.findOne({ userId: params.userId });
	return doc ? mapDemoUserDoc(doc) : null;
}

export interface DemoUserListItem {
	id: typeof asUserId extends (id: string) => infer R ? R : never;
	name: string;
	email: string;
}

export async function listAllDemoUsers(db: MongoDbPort): Promise<User[]> {
	const collection = getDemoUsersCollection(db);
	const docs = await collection.find().toArray();
	return docs.map(mapDemoUserDoc);
}
