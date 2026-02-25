import { describe, expect, it, vi } from "vitest";
import {
	createMongoDbPort,
	createStringIdFilter,
	type MongoCollection,
	type MongoDocument,
	type MongoFindCursor,
	type MongoInsertDocument,
} from "@/modules/introductions/infrastructure/mongodb/mongo-db-port";

interface DemoDocument {
	name: string;
}

interface DemoDocumentWithRequiredId {
	name: string;
	_id: { toHexString(): string };
}

function assertMongoInsertDocumentType<TDocument extends MongoDocument>(
	_document: MongoInsertDocument<TDocument>,
): void {}

function createFindCursorStub(): MongoFindCursor<DemoDocument> {
	const findCursor: MongoFindCursor<DemoDocument> = {
		toArray: vi.fn().mockResolvedValue([]),
		sort: vi.fn(),
		limit: vi.fn(),
	};

	findCursor.sort = vi.fn().mockReturnValue(findCursor);
	findCursor.limit = vi.fn().mockReturnValue(findCursor);
	return findCursor;
}

function createCollectionStub(): MongoCollection<DemoDocument> {
	const findCursor = createFindCursorStub();

	return {
		find: vi.fn().mockReturnValue(findCursor),
		findOne: vi.fn().mockResolvedValue(null),
		insertOne: vi.fn().mockResolvedValue({
			insertedId: {
				toHexString: () => "65f1a5b2c3d4e5f607182940",
			},
		}),
		updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
		aggregate: vi.fn().mockReturnValue({
			toArray: vi.fn().mockResolvedValue([]),
		}),
	};
}

describe("createMongoDbPort", () => {
	it("mirrors Mongo optional-unless-required _id typing", () => {
		assertMongoInsertDocumentType<DemoDocument>({
			name: "Demo User",
		});
		assertMongoInsertDocumentType<DemoDocumentWithRequiredId>({
			name: "Demo User",
			_id: { toHexString: () => "65f1a5b2c3d4e5f607182940" },
		});

		// @ts-expect-error _id remains required when the schema requires it
		assertMongoInsertDocumentType<DemoDocumentWithRequiredId>({
			name: "Demo User",
		});

		expect(true).toBe(true);
	});

	it("returns a typed collection from the wrapped database", () => {
		const collection = createCollectionStub();
		const collectionCalls: string[] = [];
		const db = {
			collection<TDocument extends MongoDocument>(
				name: string,
			): MongoCollection<TDocument> {
				collectionCalls.push(name);
				return collection as unknown as MongoCollection<TDocument>;
			},
		};

		const dbPort = createMongoDbPort(db);
		const result = dbPort.collection<DemoDocument>("demo_users");

		expect(collectionCalls).toEqual(["demo_users"]);
		expect(result).toBe(collection);
	});

	it("allows inserts without an explicit _id", async () => {
		const collection = createCollectionStub();
		const document: DemoDocument = {
			name: "Demo User",
		};

		await collection.insertOne(document);

		expect(collection.insertOne).toHaveBeenCalledWith(document);
	});
});

describe("createStringIdFilter", () => {
	it("creates an _id filter for valid Mongo object IDs", () => {
		const id = "65f1a5b2c3d4e5f607182940";

		const filter = createStringIdFilter(id);

		expect(filter?._id.toHexString()).toBe(id);
	});

	it("returns undefined for invalid IDs", () => {
		expect(createStringIdFilter("not-a-valid-object-id")).toBeUndefined();
	});
});
