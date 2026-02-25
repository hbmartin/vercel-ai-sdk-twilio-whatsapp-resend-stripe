import { ObjectId } from "mongodb";

const MONGO_HEX_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

export function createMongoObjectIdFromHex(id: string): ObjectId | undefined {
	if (!MONGO_HEX_ID_PATTERN.test(id)) {
		return undefined;
	}

	return ObjectId.createFromHexString(id);
}
