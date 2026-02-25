import "server-only";

import { type Db, MongoClient } from "mongodb";
import { getMongoDbConfig } from "@/modules/kernel/config/mongodb";
import { ConfigurationError } from "@/modules/kernel/domain";

let cachedClient: MongoClient | undefined;
let cachedDb: Db | undefined;

export function getMongoDb(): Db {
	if (cachedDb) {
		return cachedDb;
	}

	const config = getMongoDbConfig();

	if (!config.uri) {
		throw new ConfigurationError(
			"Missing required MongoDB configuration: MONGODB_URI. " +
				"Set this environment variable or check your setup.",
			{ missingEnvVars: ["MONGODB_URI"] },
		);
	}

	cachedClient = new MongoClient(config.uri);
	cachedDb = cachedClient.db(config.database);

	return cachedDb;
}
