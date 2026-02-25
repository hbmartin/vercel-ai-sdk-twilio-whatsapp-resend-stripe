import { BootstrapRefusedError, PERMISSION_KEYS } from "@/modules/admin";
import { normalizedEmailSchema } from "@/modules/kernel";
import { getNameFromEmail } from "@/modules/kernel/domain";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import { adminActionPermission } from "@/modules/kernel/infrastructure/db/schema";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { createPasswordHasher } from "@/modules/users/infrastructure/password-hasher-bcrypt";
import { db } from "./db-client";
import { getPrompter } from "./prompt";

async function main() {
	const userRepository = createUserRepository();
	const userCount = await userRepository.countUsers();

	if (userCount > 0) {
		throw new BootstrapRefusedError(userCount);
	}

	const { prompt, promptClose } = getPrompter();
	let email: string;
	let phone: string;
	let password: string;
	try {
		email = await prompt("Email: ");
		phone = await prompt("Phone (E.164): ");
		password = await prompt("Password: ");
	} finally {
		promptClose();
	}

	const normalizedEmailResult = normalizedEmailSchema.safeParse(email);
	if (!normalizedEmailResult.success) {
		throw new Error("A valid email is required.");
	}
	const normalizedEmail = normalizedEmailResult.data;
	const e164Phone = toE164PhoneNumber(phone);
	if (!password) {
		throw new Error("A password is required.");
	}

	const passwordHasher = createPasswordHasher();
	const hashedPassword = await passwordHasher.hash(password);

	const createdUser = await userRepository.create({
		kind: "internal",
		name: getNameFromEmail(normalizedEmail),
		email: normalizedEmail,
		phone: e164Phone,
		hashedPassword,
	});

	const permissionRows = Object.values(PERMISSION_KEYS).map(
		(permissionKey) => ({
			userId: createdUser.id,
			permissionKey,
			scopeType: "global",
			scopeId: null,
			grantedBy: null,
		}),
	);

	await db.insert(adminActionPermission).values(permissionRows);

	console.log("Bootstrap complete.");
	console.log(`User ID: ${createdUser.id}`);
}

main().catch((error) => {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`Bootstrap failed: ${message}`);
	process.exit(1);
});
