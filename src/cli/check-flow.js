import { runCheck } from '../check.js';

export async function run({ path, parsedLanguages, strict, overrides, recursive, json }) {
	if (recursive) {
		const { runCheckRecursive } = await import('../check-recursive.js');
		runCheckRecursive({ startDir: path, parsedLanguages, strict, overrides, json });
		return;
	}
	runCheck({ path, parsedLanguages, strict, overrides, json });
}
