import { parseCliArgs, printHelp, printVersion } from './options.js';
import { dispatchValues } from './dispatch.js';

export async function main(args) {
	const parsed = parseCliArgs(args);
	if (!parsed) {
		return;
	}
	if (parsed.values.help) {
		printHelp();
		return;
	}
	if (parsed.values.version) {
		printVersion();
		return;
	}
	await dispatchValues(parsed.values);
}
