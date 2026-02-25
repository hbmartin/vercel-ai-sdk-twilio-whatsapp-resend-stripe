import "server-only";

import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import { createDefaultIdGenerator } from "@/modules/kernel/infrastructure/default-ports";
import { createCachedFactory } from "./shared/singleton";

export const getDefaultIdGenerator = createCachedFactory<IdGenerator, void>(
	() => createDefaultIdGenerator(),
);
