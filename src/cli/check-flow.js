import { runCheck } from '../check.js';
import { NO_LANGUAGE_FILTER } from '../compare.js';
import { NOT_PROVIDED } from './options.js';

export async function run({ path, parsedLanguages, strict, overrides, recursive, json }) {
	let filter = parsedLanguages;
	if (filter === NOT_PROVIDED) {
		filter = NO_LANGUAGE_FILTER;
	}
	if (recursive) {
		const { runCheckRecursive } = await import('../check-recursive.js');
		runCheckRecursive({ startDir: path, parsedLanguages: filter, strict, overrides, json });
		return;
	}
	runCheck({ path, parsedLanguages: filter, strict, overrides, json });
}
