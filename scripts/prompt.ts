import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

export function getPrompter() {
	const rl = createInterface({ input: stdin, output: stdout });
	const prompt = async (question: string): Promise<string> => {
		const answer = await rl.question(question);
		return answer.trim();
	};
	return { prompt, promptClose: () => rl.close() };
}
