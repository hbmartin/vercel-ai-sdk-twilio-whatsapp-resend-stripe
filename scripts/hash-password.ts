import { hash } from "bcrypt-ts";

async function main() {
	const password = process.argv[2];

	if (!password) {
		console.error("Usage: npx tsx scripts/hash-password.ts <password>");
		process.exit(1);
	}

	const saltRounds = 10;
	const hashedPassword = await hash(password, saltRounds);

	console.log(hashedPassword);
}

main();
