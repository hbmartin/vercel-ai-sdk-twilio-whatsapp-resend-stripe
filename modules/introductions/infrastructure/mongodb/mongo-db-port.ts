import type { OptionalUnlessRequiredId } from "mongodb";
import { createMongoObjectIdFromHex } from "@/modules/kernel/infrastructure/mongodb/object-id";

export interface MongoHexId {
	toHexString(): string;
}

export type MongoDocument = object;

type MongoInferredId<TDocument extends MongoDocument> = TDocument extends {
	_id: infer TId;
}
	? TId
	: MongoHexId;

export type MongoDocumentWithId<TDocument extends MongoDocument> = Omit<
	TDocument,
	"_id"
> & {
	_id: MongoInferredId<TDocument>;
};

export type MongoInsertDocument<TDocument extends MongoDocument> =
	OptionalUnlessRequiredId<TDocument>;

export interface MongoFindCursor<TDocument extends MongoDocument> {
	toArray(): Promise<TDocument[]>;
	sort(sort: Record<string, 1 | -1>): MongoFindCursor<TDocument>;
	limit(limit: number): MongoFindCursor<TDocument>;
}

export interface MongoAggregateCursor<TDocument extends MongoDocument> {
	toArray(): Promise<TDocument[]>;
}

export interface MongoCollection<TDocument extends MongoDocument> {
	find(
		filter?: Record<string, unknown>,
	): MongoFindCursor<MongoDocumentWithId<TDocument>>;
	findOne(
		filter: Record<string, unknown>,
	): Promise<MongoDocumentWithId<TDocument> | null>;
	insertOne(
		document: MongoInsertDocument<TDocument>,
	): Promise<{ insertedId: MongoInferredId<TDocument> }>;
	updateOne(
		filter: Record<string, unknown>,
		update: Record<string, unknown>,
	): Promise<unknown>;
	aggregate<TAggregate extends MongoDocument>(
		pipeline: Record<string, unknown>[],
	): MongoAggregateCursor<TAggregate>;
}

export interface MongoDbPort {
	collection<TDocument extends MongoDocument>(
		name: string,
	): MongoCollection<TDocument>;
}

interface MongoDatabase {
	collection<TDocument extends MongoDocument>(
		name: string,
	): MongoCollection<TDocument>;
}

export function createMongoDbPort(db: MongoDatabase): MongoDbPort {
	return {
		collection<TDocument extends MongoDocument>(
			name: string,
		): MongoCollection<TDocument> {
			return db.collection<TDocument>(name);
		},
	};
}

export function createStringIdFilter(
	id: string,
): { _id: MongoHexId } | undefined {
	const objectId = createMongoObjectIdFromHex(id);
	if (!objectId) {
		return undefined;
	}

	return {
		_id: objectId,
	};
}
